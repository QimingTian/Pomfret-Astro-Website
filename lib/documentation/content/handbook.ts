import type { DocsPageDef } from '@/lib/documentation/content-types'
import type { DocsSectionId } from '@/lib/documentation/catalog-meta'

export const HANDBOOK_SECTIONS: Array<{
  id: DocsSectionId
  title: string
  description: string
  pages: DocsPageDef[]
}> = [
  {
    "id": "overview",
    "title": "Overview",
    "description": "A clear night is the rarest thing an observatory owns. For too long, that night waited on a person in the building. Pomfret Astro Network, or PAN, was built so.",
    "pages": [
      {
        "slug": "overview",
        "title": "Overview",
        "summary": "A clear night is the rarest thing an observatory owns. For too long, that night waited on a person in the building. Pomfret Astro Network, or PAN, was built so the telescope can keep working when no one is there to run it.",
        "kind": "explanation",
        "status": "available",
        "keywords": [
          "Overview",
          "Pomfret",
          "Astro",
          "Network"
        ],
        "blocks": [
          {
            "type": "p",
            "text": "A clear night is the rarest thing an observatory owns. For too long, that night waited on a person in the building. Pomfret Astro Network, or PAN, was built so the telescope can keep working when no one is there to run it."
          },
          {
            "type": "p",
            "text": "PAN is an advanced observatory automation system. It brings remote observing, automatic scheduling, and unattended operation into one platform, and it gives every observatory that joins a way to observe more of the sky, more often, with far less nightly effort. A member plans the observation and receives the data. The observatory keeps its telescope, its community, and its standards. The night itself becomes something the system can carry."
          },
          {
            "type": "p",
            "text": "The same platform can serve one school or a network of observatories. Each site decides how openly it shares its sky. The ambition is simple: every good night should count."
          },
          {
            "type": "p",
            "text": "The network, membership, and access rules are in Chapter 2. How a night is scheduled is in Chapter 3. Using the system for an observation is in Chapter 4."
          }
        ]
      }
    ]
  },
  {
    "id": "network",
    "title": "Observatory Network and Member System",
    "description": "PAN is a network of independently operated observatories that share one platform. Each observatory in the catalog has its own name, time zone, coordinates.",
    "pages": [
      {
        "slug": "member-system",
        "title": "Observatory Network and Member System",
        "summary": "PAN is a network of independently operated observatories that share one platform. Each observatory in the catalog has its own name, time zone, coordinates, elevation, schedule.",
        "kind": "explanation",
        "status": "available",
        "keywords": [
          "Observatory",
          "Network",
          "and",
          "Member",
          "System"
        ],
        "blocks": [
          {
            "type": "p",
            "text": "PAN is a network of independently operated observatories that share one platform. Each observatory in the catalog has its own name, time zone, coordinates, elevation, schedule hours, storm-alert source, and storage for finished files. When you select an observatory, Weather, Plan, and Remote all follow that site: the clock, the altitude of a target, and the weather used for scheduling."
          },
          {
            "type": "p",
            "text": "Every catalog site uses the same accounts, the same Remote forms, and the same scheduling rules. What changes from site to site is geography, the local clock, the hours on the schedule, the weather page prepared for that observatory, the access policy, and the instruments the site provides. Choosing a site is covered in Section 4b. The scheduling rules are in Chapter 3."
          },
          {
            "type": "p",
            "text": "Membership is separate from having an account. Every signed-in user has one affiliation. At sign-up you choose an observatory in the catalog, or Continue As Guest. Sign-up itself is in Section 4a."
          },
          {
            "type": "p",
            "text": "If your email matches an auto-join suffix that the observatory has configured, you become a member of that site at once. Otherwise the affiliation is held as a membership request. An administrator of that site approves or rejects the request. While the request is waiting, Account shows that membership is pending. Membership imaging at that observatory opens when an administrator approves the request. How an administrator sets auto-join and reviews these requests is part of the access policy in Section 6h and the member list in Section 6j."
          },
          {
            "type": "p",
            "text": "A guest has an account and no home observatory. A guest may select any catalog site and use the tools that do not require imaging rights. Whether a guest may submit a session depends on the selected observatory. The site may keep guests closed, allow them to submit directly, hold every guest session for approval, or allow a shorter session and hold one that exceeds a duration limit. The same policy can open the observatory to members of other observatories, from every other site or from a chosen list, with the same kind of duration or approval rule. Those controls are in Section 6h."
          },
          {
            "type": "p",
            "text": "Some imaging requests wait for an administrator even when the person is already a member. A member’s project that exceeds the site’s project duration limit is held for approval before it can be scheduled. A guest session or a visiting session follows the approval rule that observatory has set. Remote says when a request is waiting. An administrator of that site approves the request so it may proceed, or rejects it. Submitting such a session is covered in Section 4c."
          },
          {
            "type": "p",
            "text": "Roles inside a site are Member and Admin. A site administrator manages that observatory’s members, approvals, schedule, and safety controls, as described in Chapter 6. A network administrator can operate across sites. Remote may show the night and still decline a submission when the email is unverified, membership is pending, a request is waiting for approval, or the site’s guest policy does not include that person."
          },
          {
            "type": "p",
            "text": "One observatory can remain open only to its own community. Another can share its sky more widely. Each member keeps one home affiliation, and any wider access is granted by the observatory that owns the telescope."
          }
        ]
      }
    ]
  },
  {
    "id": "scheduling",
    "title": "Automatic Scheduling Algorithm",
    "description": "Each observatory has its own queue. A request enters that queue when it is submitted and allowed to proceed. Submission is in Section 4c. Membership and.",
    "pages": [
      {
        "slug": "scheduling",
        "title": "Automatic Scheduling Algorithm",
        "summary": "Each observatory has its own queue. A request enters that queue when it is submitted and allowed to proceed. Submission is in Section 4c. Membership and approval are in Chapter 2.",
        "kind": "explanation",
        "status": "available",
        "keywords": [
          "Automatic",
          "Scheduling",
          "Algorithm"
        ],
        "blocks": [
          {
            "type": "p",
            "text": "Each observatory has its own queue. A request enters that queue when it is submitted and allowed to proceed. Submission is in Section 4c. Membership and approval are in Chapter 2. Reconcile is the scheduling pass that looks at the remaining night, keeps work that is still valid, and tries to place pending requests. The pass runs again as weather, closures, and finished sessions change the night. Tonight’s Schedule is the visible result of the latest placement."
          },
          {
            "type": "p",
            "text": "A scheduled start is a plan. Delivery checks the same night again when the time arrives. Weather can worsen, a closed window can appear, Emergency STOP can be engaged, or the agent can be offline. Any of those conditions can keep a previously scheduled session from being sent to NINA. If the weather forecast cannot be read, or the forecast is incomplete, delivery is refused. If the all-sky camera cannot be reached, its sky reading is missing, or that reading is stale, the camera is left out of the check and the forecast is used instead. A missing or stale reading from the NINA safety monitor does not decide delivery. Closed windows are in Section 6c. Emergency STOP is in Section 6b. The all-sky camera is in Chapter 5. The weather page an observer reads is in Section 4b."
          },
          {
            "type": "p",
            "text": "Placement looks for a free interval in which the whole estimated session can run. The estimate is the imaging time plus overhead. For a deep-sky session or a project sub-session, the base overhead is 15 minutes when the imaging itself is under one hour, and 50 minutes when the imaging is one hour or longer. Cooling adds 10 minutes unless the session was submitted with No Cooling. Each filter after the first adds 5 minutes. Dithering adds 5 minutes on a single deep-sky session. If the planned block crosses the meridian, 15 minutes are added for the flip. A variable-star session uses the chosen block length plus 30 minutes of overhead, plus 10 minutes when cooling is enabled, plus 15 minutes when the block crosses the meridian. An exoplanet session uses the transit window, padded by 30 minutes before ingress and 10 minutes after egress. The form that collects cooling, filters, and dithering is in Section 4c."
          },
          {
            "type": "p",
            "text": "The target must remain at or above the site’s minimum altitude for the entire estimated session. The default minimum is 30 degrees. Administrators can change that floor in Automatic Scheduling Customization. For details, see Section 6g. Altitude is sampled across the window, so a target that is high enough at the start and too low before the end is left unplaced."
          },
          {
            "type": "p",
            "text": "Weather coverage uses the forecast for the observatory’s coordinates. By default, at least 90 percent of the session window must fall inside weather-permitted time. A session may span more than one clear spell if that coverage still holds. Administrators can raise or lower the required percentage in Section 6g. Some precipitation and snowfall conditions close the whole night, including hours outside a single session. Where a site runs the all-sky camera, that camera also contributes to the safety checks. For details, see Chapter 5."
          },
          {
            "type": "p",
            "text": "Moon avoidance applies to deep-sky work when the site has left it on, which is the default. The required separation depends on the filter and on the age of the Moon. At full Moon the required separation is 110 degrees for luminance, red, green, and blue, 95 degrees for OIII, 65 degrees for SII, and 55 degrees for H-alpha. The requirement eases as the Moon wanes toward new, and it is halved when the Moon is above the horizon but lower than 10 degrees. A Moon below the horizon does not block the filter. The check is applied across the session window, so a target that is clear of the Moon at dusk can still fail if the Moon later moves too close. Variable-star and exoplanet sessions are exempt from moon avoidance. If only some filters in a plan remain usable, the scheduler may use a narrower window. Turning moon avoidance off is in Section 6g."
          },
          {
            "type": "p",
            "text": "Closed windows remove time that the administrator has reserved. Emergency STOP removes automatic delivery until an administrator clears it. Work that is already in progress occupies its interval, and an active project may reserve the time when its target is high enough so that another request does not take the only usable window. Other requests may still use genuine gaps. Current Sessions order is the priority the scheduler respects when sessions compete. An administrator can change that order, as described in Section 6d. A session that cannot be placed stays unplaced and keeps a reason, which Remote shows as described in Section 4c. Inside project planning, a sub-session may take the frames that fit a viable clear window and leave the rest for a later night."
          },
          {
            "type": "p",
            "text": "Project Mode changes the shape of the work. The project stores the total plan and the frames still remaining. Each night, reconcile schedules sub-sessions for the frames that can still be taken. A mosaic does the same for each panel. When a sub-session finishes, the remaining counts fall, and the next night continues from what is left. For Output Type Raw, each completed sub-session reduces the remaining count by the frames planned for that night. For Accepted Raw, the reduction uses the number of accepted lights reported after end-of-session grading on the observatory PC, which may be lower than the plan if some frames were rejected. Until that grading upload arrives, the scheduler does not treat the night as ready to replan more sub-sessions for the same work. A failed sub-session can hold the project for the rest of that night until an operator acts. Turning Project Mode on is in Section 4c. Editing a project is in Section 4d."
          },
          {
            "type": "p",
            "text": "A site that has never changed Automatic Scheduling Customization uses moon avoidance on, a 30 degree altitude floor, and 90 percent weather coverage. Section 6g describes how an administrator changes those three values."
          }
        ]
      }
    ]
  },
  {
    "id": "how-to-use",
    "title": "How to Use",
    "description": "When you first visit the PAN website, click Log In in the upper right corner and then choose Sign Up. The form, titled Create An Account, asks for your first.",
    "pages": [
      {
        "slug": "sign-up",
        "title": "Sign Up",
        "summary": "When you first visit the PAN website, click Log In in the upper right corner and then choose Sign Up. The form, titled Create An Account, asks for your first name, last name.",
        "kind": "explanation",
        "status": "available",
        "keywords": [
          "Sign"
        ],
        "blocks": [
          {
            "type": "p",
            "text": "When you first visit the PAN website, click Log In in the upper right corner and then choose Sign Up. The form, titled Create An Account, asks for your first name, last name, username, email address, password, and password confirmation. The username must be 3 to 32 characters and may contain letters, numbers, periods, underscores, and hyphens. The password must be at least 8 characters."
          },
          {
            "type": "p",
            "text": "On the same form you choose an affiliation: an observatory in the catalog, or Continue As Guest. An affiliation tells the network which observatory you belong to. A guest account is for people who are not members of a catalog observatory and who intend to use a site that has opened itself to guests. The membership rules, guest access, and approval requests are in Chapter 2."
          },
          {
            "type": "p",
            "text": "After a successful sign-up, PAN signs you in and sends a verification message to the email address you entered. You can open the site immediately. Submitting an imaging session requires a verified address. The verification link expires after 24 hours. If the message does not arrive, Account and Remote both offer a way to send it again. The verification message is also described in Section 4e. If you chose an observatory and your email does not match that site’s auto-join rule, your membership stays pending until an administrator approves it. You can still sign in while that request is waiting. For details, see Chapter 2."
          },
          {
            "type": "p",
            "text": "If you already have an account, use Log In with either your email address or your username."
          }
        ]
      },
      {
        "slug": "site-switch-weather-and-plan",
        "title": "Site Switch, Weather, and Plan",
        "summary": "An observing night starts by choosing the observatory you intend to use. The control in the upper right of the header is the site switch. Until a site is chosen, Weather, Plan.",
        "kind": "explanation",
        "status": "available",
        "keywords": [
          "Site",
          "Switch",
          "Weather",
          "and",
          "Plan"
        ],
        "blocks": [
          {
            "type": "p",
            "text": "An observing night starts by choosing the observatory you intend to use. The control in the upper right of the header is the site switch. Until a site is chosen, Weather, Plan, and Remote stay closed, because each of those tools depends on one observatory’s sky, clock, and queue. The switch lists the observatories in the catalog. What a selected site means for membership and access is in Chapter 2."
          },
          {
            "type": "p",
            "text": "After the site is selected, open Tools and then Weather. Weather is a page customized for the selected observatory. It presents the conditions that belong to that site: the current temperature, humidity, cloud cover, and wind, the Moon’s phase, illumination, moonrise, and moonset, the quality of the coming night hour by hour as Good, Fair, or Poor, and a radar map. Where the observatory provides them, the same page also shows that site’s own sky views, such as an all-sky camera or satellite cloud imagery. The all-sky camera is described in Chapter 5. Tonight’s Schedule on Remote and the night ribbon in Plan show the weather coloring for the hours you are about to use. The scheduler uses the same forecast when it places a session and again before the sequence is delivered. For details, see Chapter 3."
          },
          {
            "type": "p",
            "text": "Plan is the atlas. Open Tools and then Plan after the site is selected. The page has two modes, Atlas and Framing."
          },
          {
            "type": "p",
            "text": "In Atlas you can move freely across the sky. The survey switch changes the imagery behind the stars. Classic shows the familiar DSS color sky. Hα only shows hydrogen emission from the Northern Sky Narrowband Survey. HBR combines that hydrogen emission with blue and red continuum. OHS shows oxygen, hydrogen, and sulfur emission. Coverage and appearance depend on the survey data available for that part of the sky. Clicking a target opens its information panel, with the name and the details the atlas knows for that object. The time control moves the sky to another moment, so you can see where a target will stand later in the night. The ribbon along the night marks civil dusk, nautical dusk, astronomical darkness, and the matching dawn times, and it carries the weather coloring for those hours."
          },
          {
            "type": "p",
            "text": "Framing locks the view to the camera’s field. The field itself comes from the rig recorded for that observatory. For details, see Section 6i. You can drag the frame, rotate it, and place it on the part of the target you want to record. When the target is larger than one field, Mosaic builds a set of panels. A grid mosaic uses rows, columns, and overlap. A custom mosaic lets you place panels yourself. The overlays show how those panels sit on the sky. When the framing is ready, Send to Remote, or Send mosaic when more than one panel is present, carries the target, the coordinates, and the framing into the Remote form. You still review the session there before you submit it. Submitting is in Section 4c."
          }
        ]
      },
      {
        "slug": "submit-your-session",
        "title": "Submit Your Session",
        "summary": "Remote is the center of the system. After you have chosen a site and, if you wish, prepared a target in Plan, you finish the request in New Imaging Session and submit it. You must.",
        "kind": "explanation",
        "status": "available",
        "keywords": [
          "Submit",
          "Your",
          "Session"
        ],
        "blocks": [
          {
            "type": "p",
            "text": "Remote is the center of the system. After you have chosen a site and, if you wish, prepared a target in Plan, you finish the request in New Imaging Session and submit it. You must be signed in, your email must be verified, and the selected observatory must allow you to image. If any of those conditions is missing, Remote says so above the form. Membership and access are in Chapter 2. Sign-up and verification are in Section 4a."
          },
          {
            "type": "p",
            "text": "The form begins with Session Type. Deep Sky Object is the ordinary imaging path. Variable Star is for photometric monitoring. Exoplanet is for a transit window taken from the catalog."
          },
          {
            "type": "p",
            "text": "For a deep-sky session, Project Mode decides how the request is held. Off means the whole exposure plan has to fit inside one night. On keeps the remaining frames and schedules later sub-sessions until the plan is complete. Mosaic On is the panel path. A mosaic sent from Plan arrives with Mosaic On, because the panels are observed as a set. You can also turn Mosaic On on Remote and prepare the panels there. How a project continues across nights is in Chapter 3."
          },
          {
            "type": "p",
            "text": "The target can be typed by name or filled from Plan. Catalog lookup resolves a recognized object to coordinates. You may also enter right ascension and declination directly. Each filter row records the filter, the exposure length, and the number of frames. A deep-sky plan may contain several filters. Variable-star and exoplanet sessions use the green channel and their own timing controls. A variable-star session asks for a duration in half-hour steps and a frame interval. An exoplanet session uses the catalog transit, including the padded window around ingress and egress, and a frame interval of its own. The padding and the duration estimate are in Chapter 3."
          },
          {
            "type": "p",
            "text": "Dithering is available for deep-sky sessions, with On and Off. Output Type for deep-sky sessions is Raw or Accepted Raw; variable-star and exoplanet sessions offer Raw or None. Raw uploads every new light frame from the session as a ZIP archive, with no quality filter. Accepted Raw runs an end-of-session frame evaluation on the observatory PC and uploads only the lights that pass; rejected frames stay on the observatory computer and are not in the download. None skips product upload on variable-star and exoplanet sessions. Accepted Raw is available only for deep-sky sessions, including Project Mode and mosaic projects; the same choice applies to every sub-session in that project. What you receive and how project progress is counted are in Section 4g and Chapter 3. Camera Temperature offers −10°C, 0°C, and No Cooling. When the ambient temperature is above 20°C, −10°C is unavailable. Estimated duration under the form includes the imaging time and the overhead for the session. For a deep-sky plan, that overhead covers the base setup allowance, cooling unless No Cooling is chosen, each filter after the first, and dithering on a single session. A variable-star estimate also includes the meridian allowance when the block that begins at nautical dusk would cross the meridian. For the full scheduling estimate, including the meridian flip on the placed window, see Chapter 3."
          },
          {
            "type": "p",
            "text": "Tonight’s Schedule sits beside the form. It shows the selected observatory’s night, the weather coloring, and the sessions that already hold time. Current Sessions lists the requests for that observatory. Start Session submits the form. Save Session stores the plan on your Account page without submitting it. Saved plans are described in Section 4h. PAN places the request if a window is available, and the observatory receives the sequence when the delivery checks pass. If the request cannot be placed, Remote keeps the reason. Placement and delivery are in Chapter 3."
          },
          {
            "type": "p",
            "text": "Some sessions wait for an administrator before they can be scheduled. A member’s project that exceeds the site’s project duration limit is one such case. Guest and visiting sessions follow the approval rule of that observatory. Remote tells you when a submission is waiting for that approval. For details, see Chapter 2."
          }
        ]
      },
      {
        "slug": "edit-session",
        "title": "Edit Session",
        "summary": "A submitted session can still be changed while it is pending or scheduled. The member who submitted the session, or an administrator, opens it on Current Sessions and chooses Edit session.",
        "kind": "explanation",
        "status": "available",
        "keywords": [
          "Edit",
          "Session"
        ],
        "blocks": [
          {
            "type": "p",
            "text": "A submitted session can still be changed while it is pending or scheduled. The member who submitted the session, or an administrator, opens it on Current Sessions and chooses Edit session. The form then returns with the values that were submitted, including the target, filters, cooling, and, for a deep-sky session, Project Mode. Revise those values and choose Finish Editing. After the observatory has started the run, the session can no longer be edited, and Remote refuses the edit."
          },
          {
            "type": "p",
            "text": "Editing a normal deep-sky session into Project Mode turns that request into a multi-night project. PAN creates the project record at that moment and schedules the remaining work from the edited plan. Editing an existing project replaces the pending plan and keeps any sub-session that has already completed, failed, or started. A project that has already begun stays with the plan that is already underway. Project scheduling is in Chapter 3. The original submission form is in Section 4c."
          }
        ]
      },
      {
        "slug": "email",
        "title": "Email",
        "summary": "PAN sends email when something changes and you may not be watching the website.",
        "kind": "explanation",
        "status": "available",
        "keywords": [
          "Email"
        ],
        "blocks": [
          {
            "type": "p",
            "text": "PAN sends email when something changes and you may not be watching the website."
          },
          {
            "type": "p",
            "text": "The first message is account verification. It is sent when the account is created, and it can be sent again from Account or Remote. The link confirms the address. Imaging opens after that confirmation. Sign-up is in Section 4a. Account is in Section 4h."
          },
          {
            "type": "p",
            "text": "When the observatory has received the NINA sequence and the session is underway, PAN emails the person who submitted it. The message names the target, the session ID, and the local start time, and it points back to Remote so the run can be followed there. Live progress is in Section 4f. For a project, the target name includes the sub-session, such as Session 2, or Session 1-3 for a mosaic panel."
          },
          {
            "type": "p",
            "text": "When a session finishes successfully, PAN sends a completion message with the target, the session ID, and the local completion time. A project completion can include the frame progress for each filter, and it says when that completion also finishes the whole project. The message directs the observer back to Remote to check the result and download the files. Downloading is in Section 4g."
          },
          {
            "type": "p",
            "text": "When a session fails, PAN sends a failure message with the same identifying details. The cause is read on Remote. If the failure needs a person at the observatory, contact that site’s administrator as described in Section 4i."
          },
          {
            "type": "p",
            "text": "Administrators receive a separate alert when the website stops receiving heartbeats from an observatory agent. That message goes to the administrators of the affected site and asks them to check the observatory, power, network, and agent. Observatory status is in Section 6e."
          }
        ]
      },
      {
        "slug": "live-progress",
        "title": "Live Progress",
        "summary": "When a session starts, the member who submitted it, or an administrator, can choose Check progress on Current Sessions. That opens the live monitor.",
        "kind": "explanation",
        "status": "available",
        "keywords": [
          "Live",
          "Progress"
        ],
        "blocks": [
          {
            "type": "p",
            "text": "When a session starts, the member who submitted it, or an administrator, can choose Check progress on Current Sessions. That opens the live monitor. Session detail lists the session name, the session code, the submission time, the coordinates, the estimated duration, the output, the contact, the imaging plan, dithering, and the camera temperature target. The terminal shows the steps the observatory reports as NINA works. The session itself is submitted as described in Section 4c."
          },
          {
            "type": "p",
            "text": "The latest image appears when the observatory has uploaded a preview. Until the first frame arrives, that pane says “No image yet.” The telescope pane shows the current pointing, including the three-dimensional view of where the mount is aimed. Precipitation radar is on the monitor. The remaining sky pane shows the all-sky camera when the selected observatory provides that camera, and otherwise shows live weather for the site. The camera is described in Chapter 5. Weather is described in Section 4b. Back to Remote returns you to the queue."
          },
          {
            "type": "p",
            "text": "Live Progress does not label individual frames as accepted or rejected. That grading happens only after the session ends on the observatory computer. For a project with Accepted Raw, Check progress on the project lists frame totals as accepted counts once each sub-session’s grading has been uploaded, not while NINA is still exposing."
          },
          {
            "type": "p",
            "text": "If the page is empty while Tonight’s Schedule shows a live session, confirm that the header still shows the same observatory and that the agent is connected. If the image stops changing in the middle of an exposure, the observatory computer and NINA are the next place to look. When a session fails, see Section 4i."
          }
        ]
      },
      {
        "slug": "data",
        "title": "Data",
        "summary": "When imaging finishes, the observatory packs the session files into a ZIP archive and uploads that archive to PAN’s cloud storage. Each observatory writes into its own storage, so.",
        "kind": "explanation",
        "status": "available",
        "keywords": [
          "Data"
        ],
        "blocks": [
          {
            "type": "p",
            "text": "When imaging finishes, the observatory uploads the session product to PAN’s cloud storage. For Output Type Raw, that product is a ZIP of the new light frames from the run. For Accepted Raw deep-sky sessions, the observatory grades lights after NINA ends, then uploads a ZIP containing only the accepted frames. Each observatory writes into its own storage, so the files from one site stay apart from the files of another. Site storage is part of the catalog described in Chapter 2. After the upload is available, the session on Current Sessions offers Download file to the member who submitted the session and to an administrator. A single session downloads at once. A project opens Select session to download, and you choose the finished sub-session."
          },
          {
            "type": "p",
            "text": "The download is the archive of that session when a ZIP was stored. If Download file is not yet offered, the upload is still in progress or the session produced no stored archive. Accepted Raw may finish with no ZIP when every light was rejected; Remote then explains that no valid frames were accepted. If grading cannot complete on the observatory PC, the site may register a failed evaluation signal instead of a ZIP, and Remote asks you to contact the observatory. A failed session may still offer a download when files were saved before the failure. A failed session is also covered in Section 4i."
          },
          {
            "type": "p",
            "text": "The Data page, under About, is the gallery of images chosen for display. The session download is how you receive the files from a completed run."
          }
        ]
      },
      {
        "slug": "account-page",
        "title": "Account Page",
        "summary": "A member’s Account page is the personal record of the account and of that member’s sessions. Account Info shows the email address, username, first name, last name, and role.",
        "kind": "explanation",
        "status": "available",
        "keywords": [
          "Account",
          "Page"
        ],
        "blocks": [
          {
            "type": "p",
            "text": "A member’s Account page is the personal record of the account and of that member’s sessions. Account Info shows the email address, username, first name, last name, and role. Update Info changes the email, username, and name. The same form can set a new password, and it asks for the current password before it saves. Leaving the new password blank keeps the current one. Changing the email starts verification again, and Account then offers Resend verification email. Verification is also described in Section 4a and Section 4e. Log out ends the session on this browser."
          },
          {
            "type": "p",
            "text": "If membership is still waiting for approval, Account says so and names the observatory. For details, see Chapter 2. If the email is not yet verified, Account is also where the verification message can be sent again."
          },
          {
            "type": "p",
            "text": "My Sessions contains Saved Sessions and Session History. Saved Sessions holds observing plans that were stored from Remote with Save Session, as described in Section 4c, so the same target and exposure plan can be loaded again later. Session History lists the sessions this account has submitted, with their outcomes."
          }
        ]
      },
      {
        "slug": "when-something-looks-wrong",
        "title": "When something looks wrong",
        "summary": "If your session fails, contact an administrator of the observatory you were using. Do that promptly, especially if the failure happened while the telescope was running. Open About.",
        "kind": "explanation",
        "status": "available",
        "keywords": [
          "When",
          "something",
          "looks",
          "wrong"
        ],
        "blocks": [
          {
            "type": "p",
            "text": "If your session fails, contact an administrator of the observatory you were using. Do that promptly, especially if the failure happened while the telescope was running. Open About and then Team. That page is where the network publishes the people responsible for each observatory and the way to reach them."
          },
          {
            "type": "p",
            "text": "Before you write, note the observatory, the target, the session code, the local time, and what Remote or Check progress showed. Live progress is in Section 4f. Failure mail is in Section 4e."
          }
        ]
      }
    ]
  },
  {
    "id": "all-sky-camera",
    "title": "All Sky Camera",
    "description": "The all-sky camera is the wide-field camera that looks at the whole sky above the observatory. PAN uses it as a live view and as one of the inputs to the.",
    "pages": [
      {
        "slug": "all-sky-camera",
        "title": "All Sky Camera",
        "summary": "The all-sky camera is the wide-field camera that looks at the whole sky above the observatory. PAN uses it as a live view and as one of the inputs to the weather and safety checks.",
        "kind": "explanation",
        "status": "available",
        "keywords": [
          "All",
          "Sky",
          "Camera",
          "ASC AI",
          "rain",
          "fisheye"
        ],
        "blocks": [
          {
            "type": "p",
            "text": "The all-sky camera is the wide-field camera that looks at the whole sky above the observatory. PAN uses it as a live view and as one of the inputs to the weather and safety checks at a site that runs the service. A site that schedules from the forecast alone follows the weather rules in Chapter 3."
          },
          {
            "type": "p",
            "text": "The hardware is a ZWO ASI662MC with a fisheye lens. The camera and its Raspberry Pi are housed together in one enclosure at the observatory. The Pi runs the camera service. That service connects to the camera through the ASI SDK, serves a live stream, captures frames on the selected schedule, and reports status back to the website. Exposure and white balance can be adjusted automatically so that daytime, twilight, and night frames remain usable."
          },
          {
            "type": "p",
            "text": "ASC AI is the sky model PAN developed for this camera, and it runs as part of the all-sky camera service. The model reads each frame and decides whether the sky is clear or cloudy, and whether rain is present. The Raspberry Pi runs that assessment and reports the result with the camera status. When the reading is usable, the sky is accepted only if ASC AI reports a clear sky and no rain. Wind and precipitation are still checked from the forecast. Rain found by ASC AI keeps the site from being ready. Between nautical dusk and nautical dawn, rain detected at a confidence of at least 99 percent can also engage Emergency STOP. Emergency STOP is described in Section 6b. A stop engaged for weather safety can be released after the conditions stay clear. If the assessment is unavailable, stale, or paused because the camera is running a capture sequence, the weather check uses the forecast instead, as described in Chapter 3."
          },
          {
            "type": "p",
            "text": "ASC AI was built through a long effort of labeling and evaluation on frames from this camera. Each training frame was marked for sky and for rain, and the work kept separate sets for training, validation, and the benchmark. The released model is ASC AI v2. It combines two image models. One reads the complete camera frame. The other reads a center crop of that frame. Their probabilities are combined before the decision, and the full-frame model carries three quarters of the weight. On the 269-frame benchmark recorded with that release, the combined decision was correct on 96.7 percent of the frames, and both the sky decision and the rain decision were correct on 97.8 percent of the frames. That benchmark was kept out of training and out of the choice of the blend."
          },
          {
            "type": "p",
            "text": "The Pi captures, streams, and assesses the sky. The website shows the live view on the weather page, on the progress monitor, and on the administrator’s All Sky Camera Control panel. Those surfaces are in Section 4b, Section 4f, and Section 6k. The safety logic can consult ASC AI together with the forecast, wind, and storm observations when it decides whether the observatory is ready. That decision feeds Observatory Status, described in Section 6e, and the delivery checks in Chapter 3."
          },
          {
            "type": "p",
            "text": "The camera is an observing aid and a safety input. The platform treats the camera reading as unusable when the camera cannot be reached, the sky assessment fails, the reading is stale, or the camera is running a capture sequence. In those cases the weather check uses the forecast, as described in Chapter 3. PAN does not compare successive frames to decide that the live view has frozen. If the stream is dark or frozen, an administrator looks at the live view and checks the Pi, the USB connection, and the camera mode. The administrator controls are in Section 6k."
          }
        ]
      }
    ]
  },
  {
    "id": "administration",
    "title": "Observatory Administration",
    "description": "An administrator uses the same Account page, with additional panels for running the observatory. The member panels remain: Account Info, Saved Sessions, and.",
    "pages": [
      {
        "slug": "account-page",
        "title": "Account Page",
        "summary": "An administrator uses the same Account page, with additional panels for running the observatory. The member panels remain: Account Info, Saved Sessions, and Session History, as.",
        "kind": "explanation",
        "status": "available",
        "keywords": [
          "Account",
          "Page"
        ],
        "blocks": [
          {
            "type": "p",
            "text": "An administrator uses the same Account page, with additional panels for running the observatory. The member panels remain: Account Info, Saved Sessions, and Session History, as described in Section 4h. Around them, the administrator sees Emergency STOP, Schedule Control, Session Control, Observatory Status, Log, Automatic Scheduling Customization, Access Control, Imaging Equipment, and the member list for the site. A site administrator sees that site’s members. A network administrator can see every member. When the observatory uses the all-sky camera service, the page also shows All Sky Camera Control. Membership requests, guest approvals, and projects that exceed the site’s duration limit are described in Chapter 2."
          },
          {
            "type": "p",
            "text": "Before changing a stop, a closure, or a scheduling threshold, confirm that the header shows the observatory you mean to operate. A network administrator can switch sites. A site administrator works within the site they administer. The later sections of this chapter describe each panel. The scheduling rules those panels influence are in Chapter 3, and the membership rules are in Chapter 2."
          }
        ]
      },
      {
        "slug": "emergency-stop",
        "title": "Emergency STOP",
        "summary": "Emergency STOP is the immediate halt for automated imaging at the selected observatory. The button reads Emergency STOP while the site is idle, STOPPING while the halt is in.",
        "kind": "explanation",
        "status": "available",
        "keywords": [
          "Emergency",
          "STOP"
        ],
        "blocks": [
          {
            "type": "p",
            "text": "Emergency STOP is the immediate halt for automated imaging at the selected observatory. The button reads Emergency STOP while the site is idle, STOPPING while the halt is in progress, and STOPPED once the site is held. Engaging it blocks new automatic deliveries and leaves the observatory in manual mode with the status Closed -- Observatory Maintenance. The hold stays in force until an administrator clears it. Use it when the site is unsafe, when weather has turned, or when automation must stop now. The effect on scheduling and delivery is in Chapter 3."
          },
          {
            "type": "p",
            "text": "A closed window is planned dark time, and that control is in Section 6c. Emergency STOP is the halt for the moment when automation must not continue."
          },
          {
            "type": "p",
            "text": "If a sequence is already running in NINA, Emergency STOP still applies. The agent sees the stop while that sequence is running, stops NINA, keeps the frames already captured, and then runs the emergency sequence, which closes the dome shutter. The button stays on STOPPING until that halt has finished, and then reads STOPPED. If the agent cannot be reached, the platform still blocks new deliveries, and it cannot itself stop a sequence that is already running on the observatory computer. The agent is the program on the observatory computer that receives that job from the platform."
          },
          {
            "type": "p",
            "text": "Clearing the stop is a deliberate return to operation. On Observatory Status, leaving manual mode or leaving Closed -- Observatory Maintenance clears the STOPPED lock. Observatory Status is in Section 6e. Confirm with the person responsible for the site that the roof, the weather, and the equipment are safe before you do that. Emergency STOP also disables Run in Session Control. Session Control is in Section 6d."
          }
        ]
      },
      {
        "slug": "schedule-control",
        "title": "Schedule Control",
        "summary": "Schedule Control closes the observatory for a chosen interval tonight. The administrator enters a description, a start time, and an end time as HH:MM, then chooses Add closed.",
        "kind": "explanation",
        "status": "available",
        "keywords": [
          "Schedule",
          "Control"
        ],
        "blocks": [
          {
            "type": "p",
            "text": "Schedule Control closes the observatory for a chosen interval tonight. The administrator enters a description, a start time, and an end time as HH:MM, then chooses Add closed window. The description is required. The times must fall inside tonight’s control window, from 4:00 PM to 8:00 AM. Existing closed windows are listed with their times and descriptions, and Remove takes a window off when the site is ready to reopen."
          },
          {
            "type": "p",
            "text": "During a closed window, PAN places no automatic work in that interval and sends the observatory no sequence for that time. How closed time affects placement is in Chapter 3. People at the observatory can still operate the telescope locally, outside PAN, if the site chooses to do so. The description should say why the window exists, so members who see an empty schedule understand that the darkness was intentional. For an immediate halt, see Section 6b."
          }
        ]
      },
      {
        "slug": "session-control",
        "title": "Session Control",
        "summary": "Session Control lists the active sessions for the observatory and gives the administrator a small set of actions. Run is available for a pending, scheduled, or planned session.",
        "kind": "explanation",
        "status": "available",
        "keywords": [
          "Session",
          "Control"
        ],
        "blocks": [
          {
            "type": "p",
            "text": "Session Control lists the active sessions for the observatory and gives the administrator a small set of actions. Run is available for a pending, scheduled, or planned session, and it is disabled while Emergency STOP is blocking the site. Emergency STOP is in Section 6b. Hold is available for those same waiting states. When a session is on hold, the same button reads Unhold. Complete and Fail mark the outcome when the administrator is closing the record by hand. In progress is available only for a session that is already marked failed. Delete removes the session."
          },
          {
            "type": "p",
            "text": "An administrator can also change priority on Current Sessions. Move appears for an administrator of that site. Completed, failed, and in-progress sessions stay where they are. Current Sessions order is the priority the scheduler respects. For details, see Chapter 3."
          },
          {
            "type": "p",
            "text": "Read the session’s current status before using these actions, and coordinate with the person at the observatory before forcing a run. A session that failed for a real equipment or weather reason should be understood before it is returned to the active list. What the observer sees after a failure is in Section 4i."
          }
        ]
      },
      {
        "slug": "observatory-status",
        "title": "Observatory Status",
        "summary": "Observatory Status shows the operating mode and the current status of the site. The mode is Auto or Manual. In Auto, the platform updates the status from the live safety and.",
        "kind": "explanation",
        "status": "available",
        "keywords": [
          "Observatory",
          "Status"
        ],
        "blocks": [
          {
            "type": "p",
            "text": "Observatory Status shows the operating mode and the current status of the site. The mode is Auto or Manual. In Auto, the platform updates the status from the weather checks, the observing hours, and the agent heartbeat. In Manual, the administrator sets the status directly. The weather checks are described in Chapter 3. The disconnected alert sent to administrators is in Section 4e."
          },
          {
            "type": "p",
            "text": "The statuses are Ready, Busy -- In Use, Disconnected, Closed -- Weather Not Permitted, Closed -- Daytime, and Closed -- Observatory Maintenance. Ready means the site may accept automatic work. Busy means a session is using the observatory. Disconnected means the platform is not hearing from the agent. At night, that status appears after 90 seconds without a heartbeat. By day, the agent may be silent for up to 25 minutes before the site is marked Disconnected, because the agent polls less often. While the site is Disconnected, no new sequence is delivered. A sequence that is already running in NINA continues on the observatory computer. The session stays in progress on the website until a completion report arrives, until the agent later reports that NINA has stopped and no completion report follows within 45 seconds, or until an administrator marks the outcome in Session Control. Session Control is in Section 6d. The closed statuses say why automatic observing is stopped: the weather gate has refused the night, the site is outside its observing hours, or the observatory is in maintenance."
          },
          {
            "type": "p",
            "text": "Engaging Emergency STOP leaves the site in Manual and Closed -- Observatory Maintenance. For details, see Section 6b. Change that status when the observatory is ready. Returning the site to Auto, or leaving the maintenance status, is also how the STOPPED lock is cleared."
          }
        ]
      },
      {
        "slug": "log",
        "title": "Log",
        "summary": "Log is the administrator’s activity record for the site. Each line says what happened, in ordinary language, and opening a line shows the session, the times, the order, and the reason.",
        "kind": "explanation",
        "status": "available",
        "keywords": [
          "Log",
          "reorder",
          "schedule",
          "reason"
        ],
        "blocks": [
          {
            "type": "p",
            "text": "Log is the administrator’s activity record for the site. Each line has the observatory time and a sentence that says what happened. A failed submission, a failed session, or an Emergency STOP is shown in red. Other lines are shown in white. Select a line to open the full record."
          },
          {
            "type": "p",
            "text": "The opened record starts with what happened, in one or two sentences. Below that, the important facts are labeled and set in white: the session, the previous status, the new status, the start time, the frames, and the observatory status. Schedule reasons are written as sentences under Why. A session-order change shows two numbered lists, Order before and Order after, from first place to last. Export downloads the loaded log as a CSV file. The time is in UTC. The event column uses the same sentence shown in the panel."
          },
          {
            "type": "p",
            "text": "Times in an opened record use the observatory clock. Pomfret uses Eastern Time. Cygnus uses Amsterdam time. The log is the first place to look when a member asks what happened to a session, or when an administrator needs to know who changed a closure, a stop, the session order, or a scheduling threshold. It records what the platform did. A device or sequence that failed on the observatory computer is explained by the NINA logs on that computer. The observer’s view of a failure is in Section 4i."
          },
          {
            "type": "h2",
            "text": "How to read a line"
          },
          {
            "type": "p",
            "text": "The sentence on the line is the event. “NGC 2175 Session 2: waiting → scheduled” means that session was placed on tonight’s schedule. “M1 - Luke Session 1: start time changed” means the session stayed scheduled and the start moved. “James Tian changed the session order” means an administrator reordered Current Sessions. Open the line to see the order before the change and the order after it."
          },
          {
            "type": "p",
            "text": "Older entries were stored in the earlier wording. The screen rewrites those entries into the same sentences, so a line recorded before this change still reads the same way. An older session-order entry may show only the order after the change, because the previous order was not stored at the time. New session-order entries store both lists, with the session names."
          },
          {
            "type": "h2",
            "text": "Schedule status"
          },
          {
            "type": "p",
            "text": "A schedule-status line is written when a session moves between waiting, scheduled, in progress, on hold, completed, and failed. The opened record shows the session name, the status before, the status after, and the start time when one exists."
          },
          {
            "type": "ul",
            "items": [
              "Waiting → scheduled: the session was placed on tonight’s schedule, and the record gives the start time.",
              "Scheduled → waiting: the session was taken off tonight’s schedule. Why names the cause that actually blocked the run: the free time that remains, the clear-weather coverage and the required percentage, the target altitude, the Moon on the remaining filters, or a forecast that could not be read. An older entry that saved only a catch-all note says that the specific cause was not recorded.",
              "A project line that only repeats its sub-sessions is hidden. The sub-session lines are the ones to read."
            ]
          },
          {
            "type": "h2",
            "text": "Tonight’s plan"
          },
          {
            "type": "p",
            "text": "A plan line is written when a session stays scheduled and the start time, the end time, or the frames change. The opened record shows the previous start, the new start, the end, and the frames, such as S 19 × 180s. A start that moves by less than a minute is treated as the same schedule and is not written again."
          },
          {
            "type": "h2",
            "text": "Why a session was placed or left waiting"
          },
          {
            "type": "p",
            "text": "The Why list explains the placement in the same terms the scheduler used. Each sentence is one check."
          },
          {
            "type": "ul",
            "items": [
              "Clear weather covering this run names the local times when the forecast allows imaging during that session.",
              "Frames in this session lists each filter, the frame count, and the exposure length.",
              "A Moon sentence means that filter was skipped because the Moon was too close. Those frames wait for a later window.",
              "The start sentence gives the local start time and the target altitude. The minimum altitude is 30 degrees unless the site has set another value.",
              "If the session did not start at the earliest open time, the next sentence names the check that failed at that earlier time, with the altitude, the clear-weather percentage, or the end of the free window.",
              "If the session takes fewer frames than the open window could hold, the reason says whether the longer run could not be placed, and which check failed, or whether the chosen start left less time or the Moon blocked a filter.",
              "The end sentence gives the local end time, the exposure time, and the setup time reserved around the exposures.",
              "The coverage sentence gives the clear-weather percentage and the altitude percentage for the run, with the required percentages beside them.",
              "When a session cannot be placed, each reason names one failed check and the measurement behind it: how much free time remains, which session already occupies the night, the target altitude and when it reaches the minimum, the best clear-weather coverage against the required percentage, or the filters the Moon blocks."
            ]
          },
          {
            "type": "h2",
            "text": "Session order"
          },
          {
            "type": "p",
            "text": "Move on Current Sessions changes the order the scheduler respects. The log line names the administrator. The opened record shows Order before and Order after. Position 1 is first in line. Completed and failed sessions stay where they are. An in-progress single-night session cannot be moved. A waiting session may move ahead of a project that is already imaging. Current Sessions order is also described in Chapter 3 and in Section 6d."
          },
          {
            "type": "h2",
            "text": "Other lines"
          },
          {
            "type": "ul",
            "items": [
              "Sent to NINA: the observatory computer received that session. A second send is recorded as sent again.",
              "Hold: a session was placed on hold, or a hold was released. A project session can also be held automatically after another session of the same project failed that night. If a session fails while the observatory stop is already active, a line says the waiting sessions stayed on hold.",
              "Session outcome: a session completed, was marked failed, or was restored to in progress. The line names the session, including a mosaic panel such as Session 1-1. A failure record says whether NINA stopped before a completion report arrived, or whether an administrator marked the session failed.",
              "Observatory status: the automatic status changed, for example from Closed, weather not permitted to Ready. An administrator change of mode or status is recorded separately. After a session failure, a separate line says the observatory was closed to Closed, Maintenance. That line is not a second failure of an unnamed session.",
              "Emergency STOP: the stop was armed, completed, or cleared, and the record names who or what triggered it.",
              "End of night: the end-of-night sequence was armed, or it was sent to NINA after the last session or at nautical dawn.",
              "Closed window: a scheduling closure was added or removed in Schedule Control.",
              "New session, edit, and removal: a session was queued, a waiting session was edited, or a session was deleted.",
              "Approval and access: a guest request, a membership request, or a session waiting for administrator approval was decided.",
              "Frame progress: an administrator changed the recorded frame counts for a project."
            ]
          },
          {
            "type": "p",
            "text": "Routine progress messages from a running session, such as a start email or a completion email, are kept in the log and are left out of the Log panel so the panel stays readable. The CSV export includes the entries currently loaded in the panel."
          }
        ]
      },
      {
        "slug": "automatic-scheduling-customization",
        "title": "Automatic Scheduling Customization",
        "summary": "Automatic Scheduling Customization lets each observatory set three scheduling values. Moon avoidance can be turned on or off. The default is on. The minimum altitude is a number.",
        "kind": "explanation",
        "status": "available",
        "keywords": [
          "Automatic",
          "Scheduling",
          "Customization"
        ],
        "blocks": [
          {
            "type": "p",
            "text": "Automatic Scheduling Customization lets each observatory set three scheduling values. Moon avoidance can be turned on or off. The default is on. The minimum altitude is a number of degrees, and the default is 30. The weather coverage requirement is a percentage of the session window, and the default is 90. The rules those values feed are in Chapter 3."
          },
          {
            "type": "p",
            "text": "These values are stored for the site and are applied when sessions are placed and again when a sequence is delivered. Raising the altitude or the coverage makes placement stricter. Lowering them lets lower targets or less certain weather through. Turning moon avoidance off allows deep-sky work closer to the Moon than the default rules permit. Change one value at a time when you can, tell the operators, and watch a few nights before changing another. A site that leaves this panel unchanged keeps the defaults in Chapter 3."
          }
        ]
      },
      {
        "slug": "access-control",
        "title": "Access Control",
        "summary": "Access Control is where an observatory decides who may use its telescope. The membership and guest rules behind these choices are in Chapter 2. This panel is where the choice is.",
        "kind": "explanation",
        "status": "available",
        "keywords": [
          "Access",
          "Control"
        ],
        "blocks": [
          {
            "type": "p",
            "text": "Access Control is where an observatory decides who may use its telescope. The membership and guest rules behind these choices are in Chapter 2. This panel is where the choice is made."
          },
          {
            "type": "p",
            "text": "Open to Guest can be Open or Closed. When it is open, Guest sessions can be Direct access, Always approve, or Free under limit. Direct access lets an eligible guest submit without a separate grant. Always approve holds every guest session for an administrator. Free under limit lets shorter guest sessions proceed and holds a session that exceeds the hour limit."
          },
          {
            "type": "p",
            "text": "Open to other observatories’ members can likewise be Open or Closed. When it is open, Which observatories is All or Specific. Specific then lists the other catalog sites so the administrator can choose which of them may visit. Other members’ sessions uses the same three choices: Direct access, Always approve, or Free under limit."
          },
          {
            "type": "p",
            "text": "Own members project duration limit is the hour threshold above which a member’s project waits for approval. The platform default is 30 hours until a site sets another value. Auto-join email suffixes lists the email endings that become members of this site at sign-up without a separate membership request. An ending is written with the at sign and the observatory’s mail domain. Save stores the panel. Changing these settings affects new submissions and new sign-ups. Sign-up is in Section 4a. A waiting submission is described in Section 4c."
          }
        ]
      },
      {
        "slug": "imaging-equipment",
        "title": "Imaging Equipment",
        "summary": "Imaging Equipment records the rig that Plan uses to draw the camera frame. Framing is in Section 4b. A site can keep more than one rig. Add Rig creates another record. Each rig.",
        "kind": "explanation",
        "status": "available",
        "keywords": [
          "Imaging",
          "Equipment"
        ],
        "blocks": [
          {
            "type": "p",
            "text": "Imaging Equipment records the rig that Plan uses to draw the camera frame. Framing is in Section 4b. A site can keep more than one rig. Add Rig creates another record. Each rig has a name, focal length in millimetres, pixel size in micrometres, sensor width and height in pixels, and field rotation in degrees. Save stores the selected rig. Delete Rig removes it."
          },
          {
            "type": "p",
            "text": "Plate-solve image accepts a picture or a FITS file and fills the remaining fields from the solved result. The administrator still reviews those fields and saves them. Camera, mount, and filter control stay on the observatory computer, in NINA. When the optics or the camera change, update the rig so Framing shows the field that the telescope will record."
          }
        ]
      },
      {
        "slug": "members",
        "title": "Members",
        "summary": "The member panel lists the people who belong to the administrator’s site, under the name of that observatory. A network administrator can switch the list to every member. Each row.",
        "kind": "explanation",
        "status": "available",
        "keywords": [
          "Members"
        ],
        "blocks": [
          {
            "type": "p",
            "text": "The member panel lists the people who belong to the administrator’s site, under the name of that observatory. A network administrator can switch the list to every member. Each row shows the name and the roles. Check Info opens the first name, last name, username, email, role, whether the email is verified, the date the person became a member, and the affiliations. Edit Info changes the site role and can mark the email Verified or Not verified. The person’s name, username, and email stay as that member set them on Account, described in Section 4h. Remove takes the person off the site. If that was their last observatory, the account becomes a guest. A network administrator can permanently delete an account, and the panel asks for confirmation before either removal. Roles and affiliation are in Chapter 2."
          },
          {
            "type": "p",
            "text": "Use the role change when someone should be able to stop the observatory, close a window, or approve members. An administrator’s own row is left unchanged from this panel. Approvals themselves are described in Chapter 2. The controls that create those approvals are in Section 6h."
          }
        ]
      },
      {
        "slug": "all-sky-camera-control",
        "title": "All Sky Camera Control",
        "summary": "All Sky Camera Control appears for an observatory that uses the all-sky camera service PAN provides. The panel shows the live view, a histogram, and the camera mode. The modes are.",
        "kind": "explanation",
        "status": "available",
        "keywords": [
          "All",
          "Sky",
          "Camera",
          "Control"
        ],
        "blocks": [
          {
            "type": "p",
            "text": "All Sky Camera Control appears for an observatory that uses the all-sky camera service PAN provides. The panel shows the live view, a histogram, and the camera mode. The modes are Stream, Auto, half hour, Hour, and Off. If the camera is running a capture sequence, the preview reads “All Sky Camera Is Executing A Sequence.”"
          },
          {
            "type": "p",
            "text": "Camera Settings holds Gain, Gamma, Video Exp, Photo Exp, WB R, and WB B. In Auto, half hour, and Hour, those camera settings are managed by the service and the panel shows the recent tuning history. Sequence Settings starts and stops a capture sequence, with the frame count, interval, gain, gamma, exposure, and folder name. The camera hardware and the software that runs it are in Chapter 5. Where members see the live view is in Section 4b and Section 4f."
          }
        ]
      }
    ]
  },
  {
    "id": "integration",
    "title": "Observatory Integration",
    "description": "New observatories join PAN through a guided integration carried out by the PAN team. Observatories differ in hardware, roof control, network rules, and local.",
    "pages": [
      {
        "slug": "integration",
        "title": "Observatory Integration",
        "summary": "New observatories join PAN through a guided integration carried out by the PAN team. Observatories differ in hardware, roof control, network rules, and local practice, so this.",
        "kind": "explanation",
        "status": "available",
        "keywords": [
          "Observatory",
          "Integration"
        ],
        "blocks": [
          {
            "type": "p",
            "text": "New observatories join PAN through a guided integration carried out by the PAN team. Observatories differ in hardware, roof control, network rules, and local practice, so this step is a customized service. The PAN team adds the site to the catalog."
          },
          {
            "type": "p",
            "text": "The team registers the site’s identity: name, time zone, coordinates, elevation, schedule hours, storm-alert source, and storage prefix. Those fields are the catalog described in Chapter 2. The new site receives its own queue and its own data namespace, so its nights stay separate from every other observatory. The team installs the local agent on the observatory computer, installs the NINA plugin used for mount pointing and the safety monitor, and makes the code changes the site’s hardware requires. Validation then checks that the switch shows the site, that clocks and weather follow the site’s location, that a test session enters the correct queue, that the agent polls as that site, and that a supervised delivery reaches NINA. The first nights stay attended even when the sky is clear."
          },
          {
            "type": "p",
            "text": "A site is ready for this work when it has a Windows computer that can run NINA and the agent, outbound network access to the platform, known coordinates and time zone, and people who can look after the roof, the power, and Emergency STOP. Emergency STOP is in Section 6b. Hardware support follows what NINA can already operate at that observatory. PAN delivers sequences and receives progress. Device drivers remain the ones that observatory already uses."
          }
        ]
      }
    ]
  },
  {
    "id": "releases",
    "title": "Version Releases",
    "description": "Version Releases records each major version of PAN. A release note explains what that version changed for the people who observe and for the administrators who run a site.",
    "pages": [
      {
        "slug": "pan-12",
        "title": "PAN 12",
        "summary": "PAN 12 release note: Accepted Raw for deep-sky sessions, the published handbook, and the administrator Log written in ordinary language.",
        "kind": "explanation",
        "status": "available",
        "keywords": [
          "PAN 12",
          "Version 12",
          "Accepted Raw",
          "release notes",
          "Log",
          "Documentation"
        ],
        "blocks": [
          {
            "type": "p",
            "text": "PAN 12 was released on December 28, 2026. The site is on version 12.0.2. This note is written for members who submit sessions and for administrators who run an observatory. It describes what the major version changed, and what a person needs to know before the next night."
          },
          {
            "type": "p",
            "text": "Three changes define the release. A deep-sky session now returns either every new light frame, or only the lights that pass grading on the observatory computer. The operating handbook is published as the documentation for the platform. The administrator Log now names the session and writes the reason as a sentence. The sections below follow those changes, then the scheduling and delivery corrections that belong to the same release."
          },
          {
            "type": "h2",
            "text": "Accepted Raw"
          },
          {
            "type": "p",
            "text": "A deep-sky observer often wants the frames that are worth keeping, and does not want to sort a full night of lights by hand before the data can be used. PAN 12 adds Accepted Raw for that choice. After NINA finishes, the observatory computer grades the lights from the session. The archive uploaded to PAN contains the frames that passed. Frames that were rejected stay on the observatory computer."
          },
          {
            "type": "p",
            "text": "Raw remains available. A Raw session uploads every new light frame from the run, with no quality filter. Variable-star and exoplanet sessions still offer Raw or None. None skips the product upload for those session types. Deep-sky sessions offer Raw or Accepted Raw. The earlier deep-sky choice of None is no longer offered, so a deep-sky session always has a product path."
          },
          {
            "type": "p",
            "text": "Accepted Raw applies to a single deep-sky session and to Project Mode, including a mosaic. The same choice covers every sub-session in that project. Live Progress does not mark individual frames as accepted or rejected while the session is running. Grading happens after the session ends. For a project, the remaining frame count falls by the accepted lights once that grading has been uploaded. Until the upload arrives, the scheduler does not treat the night as ready to plan more sub-sessions for the same work. If every light is rejected, Remote says that no valid frames were accepted. If grading cannot finish on the observatory computer, Remote asks the member to contact the observatory."
          },
          {
            "type": "p",
            "text": "How to choose the output type is in Section 4c. What the download contains is in Section 4g. How project progress is counted is in Chapter 3."
          },
          {
            "type": "h2",
            "text": "The handbook"
          },
          {
            "type": "p",
            "text": "PAN 12 publishes the operating handbook as Documentation under Tools. The handbook is the place to read how membership, scheduling, Remote, the all-sky camera, administration, and observatory integration work. The same text is the source of the project README, so the public documentation and the repository description stay aligned."
          },
          {
            "type": "p",
            "text": "The handbook is written for the person using the site. It names the page, the choice, and the result. Emergency STOP, a lost agent connection, and a missing safety-monitor reading are described with the limit of what the platform can do. A sequence already running on the observatory computer continues if the agent cannot be reached. A missing or stale safety-monitor reading does not decide whether a session is delivered."
          },
          {
            "type": "h2",
            "text": "The administrator Log"
          },
          {
            "type": "p",
            "text": "An administrator uses the Log to answer what happened to a session, who changed the order, and why a session left tonight’s schedule. PAN 12 rewrites that record in ordinary language. Each line has the observatory time and a sentence that says what happened. Opening a line shows the session, the status before and after, the start time, the frames, and the reason."
          },
          {
            "type": "p",
            "text": "A schedule reason now names the check that actually blocked the run: the free time that remains, the clear-weather coverage, the target altitude, the Moon, or a forecast that could not be read. A session-order change shows the order before the change and the order after it, with the session names. A failure line names the session, including a mosaic panel such as Session 1-1. After a session failure, the line that closes the observatory is recorded as an observatory status change. It is a separate record from the session failure itself. How to read the Log is in Section 6f."
          },
          {
            "type": "h2",
            "text": "Scheduling and delivery"
          },
          {
            "type": "p",
            "text": "The scheduler in PAN 12 keeps a session on tonight’s plan only while the remaining night can still support the run. If the weather no longer covers a scheduled session’s window, that session is taken off tonight’s schedule. A project sub-session that is due can be delivered when the rows ahead of it are only waiting. An earlier session that is itself due and scheduled still holds the delivery order."
          },
          {
            "type": "p",
            "text": "Project planning looks at the full night, and a sub-session takes the frames that fit a viable clear window. An extra sub-session on the same night has to leave enough clear time for its own setup. When a single-night session is edited into a project, the project keeps the original queue time, so its place in line does not jump ahead of sessions that were already waiting. Turning Project Mode on while editing a deep-sky session creates the project. A variable-star duration estimate includes cooling when cooling is selected."
          },
          {
            "type": "p",
            "text": "These rules are described in Chapter 3. Current Sessions order, and the administrator actions that change it, are in Section 6d."
          },
          {
            "type": "h2",
            "text": "Corrections in the 12 line"
          },
          {
            "type": "p",
            "text": "Version 12.0.1 restores startup of the observatory agent after the stacked-image path was removed. Without that correction, the scheduled agent could fail to start, and the site would stop receiving work from the platform."
          },
          {
            "type": "p",
            "text": "Version 12.0.2 keeps queue order when a single-night session becomes a project. Current Sessions shows the queue time, and the project stays in the place that time already held."
          },
          {
            "type": "p",
            "text": "Later corrections on December 28 and December 29 keep a scheduled session from being rewritten when the weather window no longer covers the run, and they keep the Log from describing an observatory lock as a failed session with no name. Those corrections are part of the running PAN 12 site."
          },
          {
            "type": "h2",
            "text": "What to do on the next session"
          },
          {
            "type": "p",
            "text": "A member submitting a deep-sky session should choose Raw when every new light is wanted, and Accepted Raw when the download should contain only the lights that pass grading. A project keeps that choice for every sub-session. After the session, Download file appears when the archive is ready. Section 4g describes the download, including an Accepted Raw session that finishes with no accepted frames."
          },
          {
            "type": "p",
            "text": "An administrator reviewing a night should read the Log for the session name, the status change, and the reason. A session that left the schedule because the weather no longer covered its window will say so. A failed session and the observatory lock that follows it are separate lines. Session Control remains the place to restore, complete, or fail a session by hand. Session Control is in Section 6d."
          }
        ]
      }
    ]
  }
] as Array<{
  id: DocsSectionId
  title: string
  description: string
  pages: DocsPageDef[]
}>
