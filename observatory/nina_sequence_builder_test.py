#!/usr/bin/env python3
import json
import unittest
from pathlib import Path

from nina_sequence_builder import (
    JOB_KIND,
    build_estop_sequence,
    build_run_sequence,
    materialize_job,
    parse_job_envelope,
)

ROOT = Path(__file__).resolve().parent


class NinaSequenceBuilderTests(unittest.TestCase):
    def test_single_filter_sets_coords_and_exposure(self):
        root = build_run_sequence(
            {
                "raHoursDecimal": 20.9667,
                "decDegDecimal": 44.3167,
                "filterName": "Ha",
                "exposureSeconds": 180,
                "exposureCount": 12,
                "pomfretQueueId": "queue-1",
                "templateKind": "dso",
                "targetName": "NGC7000",
                "outputMode": "raw_zip",
            }
        )
        blob = json.dumps(root)
        self.assertIn('"RAHours": 20', blob)
        self.assertIn('"Iterations": 12', blob)
        self.assertIn('"ExposureTime": 180', blob)
        self.assertIn("Ha", blob)
        self.assertEqual(root["PomfretAstro"]["QueueId"], "queue-1")
        self.assertIn("NINA.Sequencer", blob)

    def test_multi_filter_repeats_blocks(self):
        root = build_run_sequence(
            {
                "raHoursDecimal": 5.5,
                "decDegDecimal": -5.4,
                "filterName": "L",
                "exposureSeconds": 60,
                "exposureCount": 5,
                "pomfretQueueId": "queue-m",
                "templateKind": "dso",
                "filterPlans": [
                    {"filterName": "L", "exposureSeconds": 60, "exposureCount": 5},
                    {"filterName": "R", "exposureSeconds": 90, "exposureCount": 3},
                    {"filterName": "G", "exposureSeconds": 90, "exposureCount": 3},
                ],
            }
        )
        blob = json.dumps(root)
        self.assertIn("L", blob)
        self.assertIn("R", blob)
        self.assertIn("G", blob)
        self.assertGreaterEqual(blob.count("TakeManyExposures"), 3)

    def test_dither_switch_on_run_jobs(self):
        base = {
            "raHoursDecimal": 20.9,
            "decDegDecimal": 44.3,
            "filterName": "L",
            "exposureSeconds": 180,
            "exposureCount": 6,
            "pomfretQueueId": "dither-test",
        }
        cases = [
            {"templateKind": "dso"},
            {
                "templateKind": "dso",
                "filterPlans": [
                    {"filterName": "L", "exposureSeconds": 180, "exposureCount": 6},
                    {"filterName": "R", "exposureSeconds": 120, "exposureCount": 6},
                ],
            },
            {"templateKind": "variable_star"},
        ]
        for case in cases:
            with self.subTest(case=case):
                off = build_run_sequence({**base, **case, "ditherEnabled": False})
                on = build_run_sequence({**base, **case, "ditherEnabled": True})
                target_off = off["Items"]["$values"][1]["Items"]["$values"][0]
                target_on = on["Items"]["$values"][1]["Items"]["$values"][0]
                def trigger_owner(target):
                    if case["templateKind"] != "variable_star":
                        return target
                    stack = [target]
                    while stack:
                        node = stack.pop()
                        if isinstance(node, dict):
                            if "NINA.Sequencer.SequenceItem.Imaging.SmartExposure" in node.get("$type", ""):
                                return node
                            stack.extend(node.values())
                        elif isinstance(node, list):
                            stack.extend(node)
                    self.fail("Variable star SmartExposure not found")
                owner_off = trigger_owner(target_off)
                owner_on = trigger_owner(target_on)
                self.assertFalse(any("DitherAfterExposures" in t["$type"] for t in owner_off["Triggers"]["$values"]))
                triggers = [
                    t for t in owner_on["Triggers"]["$values"]
                    if "DitherAfterExposures" in t["$type"]
                ]
                if case["templateKind"] != "dso":
                    self.assertEqual(len(triggers), 0)
                    continue
                self.assertEqual(len(triggers), 1)
                trigger = triggers[0]
                self.assertEqual(trigger["AfterExposures"], 3)
                self.assertEqual(trigger["Parent"], {"$ref": owner_on["$id"]})
                runner = trigger["TriggerRunner"]
                self.assertIn("Guider.Dither", runner["Items"]["$values"][0]["$type"])
                self.assertEqual(runner["Items"]["$values"][0]["Parent"], {"$ref": runner["$id"]})

    def test_estop_sets_session_type(self):
        root = build_estop_sequence("estop-1", "ESTOPPED")
        self.assertEqual(root["PomfretAstro"]["SessionType"], "estop")
        self.assertIn("estop-1", json.dumps(root))

    def test_cygnus_site_injected_into_http_uri(self):
        root = build_run_sequence(
            {
                "raHoursDecimal": 20.9667,
                "decDegDecimal": 44.3167,
                "filterName": "Ha",
                "exposureSeconds": 180,
                "exposureCount": 2,
                "pomfretQueueId": "queue-cygnus",
                "templateKind": "dso",
                "siteId": "cygnus",
            }
        )
        blob = json.dumps(root)
        self.assertIn("session-progress?site=cygnus", blob)
        self.assertEqual(root["PomfretAstro"]["SiteId"], "cygnus")
        estop = build_estop_sequence("estop-c", "ESTOPPED", site_id="cygnus")
        self.assertIn("session-progress?site=cygnus", json.dumps(estop))

    def test_materialize_run_job(self):
        job = {
            "kind": "pomfret-nina-job",
            "version": 7,
            "command": "run",
            "queueId": "q2",
            "params": {
                "raHoursDecimal": 12.0,
                "decDegDecimal": 30.0,
                "filterName": "Sii",
                "exposureSeconds": 120,
                "exposureCount": 4,
                "pomfretQueueId": "q2",
                "templateKind": "dso",
                "ditherEnabled": True,
            },
        }
        root = materialize_job(job)
        self.assertEqual(root["PomfretAstro"]["QueueId"], "q2")
        target = root["Items"]["$values"][1]["Items"]["$values"][0]
        self.assertTrue(any(
            "DitherAfterExposures" in trigger["$type"] and trigger["AfterExposures"] == 3
            for trigger in target["Triggers"]["$values"]
        ))

    def test_parse_envelope(self):
        self.assertIsNone(parse_job_envelope({"$type": "NINA.Sequencer"}))
        job = parse_job_envelope({"PomfretAstroJob": {"kind": JOB_KIND, "command": "estop"}})
        self.assertEqual(job["command"], "estop")

    def test_variable_star_keeps_g_and_autofocus_before_exposure(self):
        root = build_run_sequence(
            {
                "raHoursDecimal": 14.2,
                "decDegDecimal": 20.1,
                "filterName": "Ha",
                "exposureSeconds": 30,
                "exposureCount": 1,
                "pomfretQueueId": "var-1",
                "templateKind": "variable_star",
                "targetName": "CR Boo",
                "variableStarWindow": {"end": {"hours": 4, "minutes": 30, "seconds": 0}},
                "variableStarTargetAdu": 0.4,
                "variableStarFrameIntervalMinutes": 3,
            }
        )
        target = None
        stack = [root]
        while stack:
            node = stack.pop()
            if isinstance(node, dict):
                t = str(node.get("$type") or "")
                if "VariableStarObjectContainer" in t:
                    target = node
                    break
                stack.extend(node.values())
            elif isinstance(node, list):
                stack.extend(node)
        self.assertIsNotNone(target)
        values = target["Items"]["$values"]
        types = [str(v.get("$type") or "").split(",")[0].rsplit(".", 1)[-1] for v in values if isinstance(v, dict)]
        switch_i = types.index("SwitchFilter")
        af_i = types.index("RunAutofocus")
        calc_i = next(i for i, t in enumerate(types) if t == "CalculateExposureTime")
        self.assertLess(switch_i, af_i)
        self.assertLess(af_i, calc_i)
        self.assertEqual(values[switch_i]["Filter"]["_name"], "G")
        self.assertEqual(values[switch_i]["Filter"]["_position"], 5)
        calc = next(v for v in values if isinstance(v, dict) and "CalculateExposureTime" in str(v.get("$type") or ""))
        self.assertEqual(calc["ExposureTimeFirst"], 10.0)
        self.assertEqual(calc["ExposureTimeMax"], 180.0)
        self.assertEqual(calc["TargetADU"], 0.4)
        wait = None
        stack2 = [target]
        while stack2:
            node = stack2.pop()
            if isinstance(node, dict):
                if "WaitForTimeSpan" in str(node.get("$type") or ""):
                    wait = node
                    break
                stack2.extend(node.values())
            elif isinstance(node, list):
                stack2.extend(node)
        self.assertIsNotNone(wait)
        self.assertEqual(wait["Time"], 180.0)
        posts = []
        for v in values:
            if not isinstance(v, dict) or "HTTP.HttpClient" not in str(v.get("$type") or ""):
                continue
            body = v.get("HttpPostBody")
            if isinstance(body, str) and body.startswith("{"):
                body = json.loads(body).get("text")
            posts.append(body)
        self.assertEqual(
            posts,
            ["Target Centered", "Filter Switched", "Autofocus Finished", "Guiding Started | Imaging Started"],
        )
        centered = next(
            v
            for v in values
            if isinstance(v, dict) and "HTTP.HttpClient" in str(v.get("$type") or "") and "Target Centered" in str(v.get("HttpPostBody"))
        )
        self.assertEqual(centered["HttpAuthUsername"], "pomfretastro")
        self.assertEqual(
            centered["HttpUri"],
            "https://www.pomfretastro.org/api/imaging/session-progress?site=pomfret",
        )
        self.assertEqual(root["PomfretAstro"]["FilterName"], "G")
        self.assertFalse(any("WaitForTransit" in str(v.get("$type") or "") for v in values))
        loop = values[-1]
        cond = loop["Conditions"]["$values"][0]
        self.assertEqual(cond["Hours"], 4)
        self.assertEqual(cond["Minutes"], 30)
        self.assertEqual(cond["Seconds"], 0)
        self.assertIn("TimeCondition", str(cond.get("$type") or ""))
        self.assertNotIn("TransitCondition", str(cond.get("$type") or ""))
        self.assertIn("TimeProvider", str(cond.get("SelectedProvider", {}).get("$type") or ""))
        self.assertNotIn("ObservationEndProvider", str(cond.get("SelectedProvider", {}).get("$type") or ""))
        exo = target["ExoPlanetDSO"]
        self.assertIn("$ref", exo["Coordinates"])
        moon_coords = exo["Moon"]["Coordinates"]
        self.assertEqual(moon_coords.get("$id"), "45")
        self.assertEqual(moon_coords.get("RA"), 0.0)

    def test_asteroid_occultation_unavailable(self):
        with self.assertRaisesRegex(ValueError, "unavailable"):
            build_run_sequence(
                {
                    "raHoursDecimal": 2.5,
                    "decDegDecimal": 20.0,
                    "filterName": "Ha",
                    "exposureSeconds": 0.5,
                    "exposureCount": 3728,
                    "pomfretQueueId": "occ-1",
                    "templateKind": "asteroid_occultation",
                    "targetName": "(704) Interamnia",
                }
            )

    def test_no_cooling_removes_cool_camera(self):
        cooled = build_run_sequence(
            {
                "raHoursDecimal": 20.9,
                "decDegDecimal": 44.3,
                "filterName": "L",
                "exposureSeconds": 180,
                "exposureCount": 6,
                "pomfretQueueId": "cool-1",
                "templateKind": "dso",
                "cameraCoolingTempC": -10,
            }
        )
        plain = build_run_sequence(
            {
                "raHoursDecimal": 20.9,
                "decDegDecimal": 44.3,
                "filterName": "L",
                "exposureSeconds": 180,
                "exposureCount": 6,
                "pomfretQueueId": "cool-2",
                "templateKind": "dso",
                "cameraCoolingTempC": None,
            }
        )

        def has_cool_camera(node):
            if isinstance(node, list):
                return any(has_cool_camera(x) for x in node)
            if isinstance(node, dict):
                t = node.get("$type")
                if isinstance(t, str) and "CoolCamera" in t:
                    return True
                return any(has_cool_camera(v) for v in node.values())
            return False

        def progress_texts(node, out=None):
            if out is None:
                out = []
            if isinstance(node, list):
                for x in node:
                    progress_texts(x, out)
                return out
            if isinstance(node, dict):
                t = node.get("$type")
                if isinstance(t, str) and "HTTP.HttpClient" in t:
                    body = node.get("HttpPostBody")
                    if isinstance(body, str):
                        try:
                            parsed = json.loads(body)
                            if isinstance(parsed, dict) and isinstance(parsed.get("text"), str):
                                out.append(parsed["text"].strip())
                            else:
                                out.append(body.replace("\r\n", "\n").strip())
                        except json.JSONDecodeError:
                            out.append(body.replace("\r\n", "\n").strip())
                for v in node.values():
                    progress_texts(v, out)
            return out

        self.assertTrue(has_cool_camera(cooled))
        self.assertFalse(has_cool_camera(plain))
        cooled_texts = progress_texts(cooled)
        plain_texts = progress_texts(plain)
        self.assertIn("Cooling Camera", cooled_texts)
        self.assertIn("Camera Cooled", cooled_texts)
        self.assertNotIn("Cooling Camera", plain_texts)
        self.assertNotIn("Camera Cooled", plain_texts)

    def test_templates_exist(self):
        folder = ROOT / "nina_templates"
        for name in (
            "Classic DSO Imaging Sequence.json",
            "Classic DSO Imaging Sequence Multi Filter.json",
            "Variable Star Sequence.json",
            "EStop.json",
            "End Night Session.json",
        ):
            self.assertTrue((folder / name).is_file(), name)


if __name__ == "__main__":
    unittest.main()
