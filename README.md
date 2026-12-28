# Pomfret Astro Network Documentation

The technical and operational documentation for the Pomfret Astro Network.

**Connect observatories. Explore the universe.**

[Production site](https://www.pomfretastro.org) · [Browse documentation on the site](https://www.pomfretastro.org/dashboard/documentation)


> This file is generated from `lib/documentation/content/handbook.ts`, the same source as the in-app PAN handbook. Do not edit `README.md` by hand — run `npm run docs:readme` after changing handbook content.


## Contents

1. [Overview](#overview)
2. [Observatory Network and Member System](#observatory-network-and-member-system)
3. [Automatic Scheduling Algorithm](#automatic-scheduling-algorithm)
4. [How to Use](#how-to-use)
   - [Sign Up](#how-to-use-sign-up)
   - [Site Switch, Weather, and Plan](#how-to-use-site-switch-weather-and-plan)
   - [Submit Your Session](#how-to-use-submit-your-session)
   - [Edit Session](#how-to-use-edit-session)
   - [Email](#how-to-use-email)
   - [Live Progress](#how-to-use-live-progress)
   - [Data](#how-to-use-data)
   - [Account Page](#how-to-use-account-page)
   - [When something looks wrong](#how-to-use-when-something-looks-wrong)
5. [All Sky Camera](#all-sky-camera)
6. [Observatory Administration](#observatory-administration)
   - [Account Page](#administration-account-page)
   - [Emergency STOP](#administration-emergency-stop)
   - [Schedule Control](#administration-schedule-control)
   - [Session Control](#administration-session-control)
   - [Observatory Status](#administration-observatory-status)
   - [Log](#administration-log)
   - [Automatic Scheduling Customization](#administration-automatic-scheduling-customization)
   - [Access Control](#administration-access-control)
   - [Imaging Equipment](#administration-imaging-equipment)
   - [Members](#administration-members)
   - [All Sky Camera Control](#administration-all-sky-camera-control)
7. [Observatory Integration](#observatory-integration)
8. [Developer](#developer)
   - [Developer](#developer-developer)
   - [Platform and Data](#developer-platform-and-data)
   - [Signed Jobs and NINA Sequences](#developer-signed-jobs-and-sequences)
   - [NINA Agent](#developer-nina-agent)
   - [Frame Evaluation (Accepted Raw)](#developer-frame-evaluation)
   - [Testing and Deployment](#developer-testing-and-deployment)

---

## Chapter 1. Overview

A clear night is the rarest thing an observatory owns. For too long, that night waited on a person in the building. Pomfret Astro Network, or PAN, was built so.

A clear night is the rarest thing an observatory owns. For too long, that night waited on a person in the building. Pomfret Astro Network, or PAN, was built so the telescope can keep working when no one is there to run it.

PAN is an advanced observatory automation system. It brings remote observing, automatic scheduling, and unattended operation into one platform, and it gives every observatory that joins a way to observe more of the sky, more often, with far less nightly effort. A member plans the observation and receives the data. The observatory keeps its telescope, its community, and its standards. The night itself becomes something the system can carry.

The same platform can serve one school or a network of observatories. Each site decides how openly it shares its sky. The ambition is simple: every good night should count.

The network, membership, and access rules are in Chapter 2. How a night is scheduled is in Chapter 3. Using the system for an observation is in Chapter 4.


## Chapter 2. Observatory Network and Member System

PAN is a network of independently operated observatories that share one platform. Each observatory in the catalog has its own name, time zone, coordinates.

PAN is a network of independently operated observatories that share one platform. Each observatory in the catalog has its own name, time zone, coordinates, elevation, schedule hours, storm-alert source, and storage for finished files. When you select an observatory, Weather, Plan, and Remote all follow that site: the clock, the altitude of a target, and the weather used for scheduling.

Every catalog site uses the same accounts, the same Remote forms, and the same scheduling rules. What changes from site to site is geography, the local clock, the hours on the schedule, the weather page prepared for that observatory, the access policy, and the instruments the site provides. Choosing a site is covered in Section 4b. The scheduling rules are in Chapter 3.

Membership is separate from having an account. Every signed-in user has one affiliation. At sign-up you choose an observatory in the catalog, or Continue As Guest. Sign-up itself is in Section 4a.

If your email matches an auto-join suffix that the observatory has configured, you become a member of that site at once. Otherwise the affiliation is held as a membership request. An administrator of that site approves or rejects the request. While the request is waiting, Account shows that membership is pending. Membership imaging at that observatory opens when an administrator approves the request. How an administrator sets auto-join and reviews these requests is part of the access policy in Section 6h and the member list in Section 6j.

A guest has an account and no home observatory. A guest may select any catalog site and use the tools that do not require imaging rights. Whether a guest may submit a session depends on the selected observatory. The site may keep guests closed, allow them to submit directly, hold every guest session for approval, or allow a shorter session and hold one that exceeds a duration limit. The same policy can open the observatory to members of other observatories, from every other site or from a chosen list, with the same kind of duration or approval rule. Those controls are in Section 6h.

Some imaging requests wait for an administrator even when the person is already a member. A member’s project that exceeds the site’s project duration limit is held for approval before it can be scheduled. A guest session or a visiting session follows the approval rule that observatory has set. Remote says when a request is waiting. An administrator of that site approves the request so it may proceed, or rejects it. Submitting such a session is covered in Section 4c.

Roles inside a site are Member and Admin. A site administrator manages that observatory’s members, approvals, schedule, and safety controls, as described in Chapter 6. A network administrator can operate across sites. Remote may show the night and still decline a submission when the email is unverified, membership is pending, a request is waiting for approval, or the site’s guest policy does not include that person.

One observatory can remain open only to its own community. Another can share its sky more widely. Each member keeps one home affiliation, and any wider access is granted by the observatory that owns the telescope.


## Chapter 3. Automatic Scheduling Algorithm

Each observatory has its own queue. A request enters that queue when it is submitted and allowed to proceed. Submission is in Section 4c. Membership and.

Each observatory has its own queue. A request enters that queue when it is submitted and allowed to proceed. Submission is in Section 4c. Membership and approval are in Chapter 2. Reconcile is the scheduling pass that looks at the remaining night, keeps work that is still valid, and tries to place pending requests. The pass runs again as weather, closures, and finished sessions change the night. Tonight’s Schedule is the visible result of the latest placement.

A scheduled start is a plan. Delivery checks the same night again when the time arrives. Weather can worsen, a closed window can appear, Emergency STOP can be engaged, or the agent can be offline. Any of those conditions can keep a previously scheduled session from being sent to NINA. If the weather forecast cannot be read, or the forecast is incomplete, delivery is refused. If the all-sky camera cannot be reached, its sky reading is missing, or that reading is stale, the camera is left out of the check and the forecast is used instead. A missing or stale reading from the NINA safety monitor does not decide delivery. Closed windows are in Section 6c. Emergency STOP is in Section 6b. The all-sky camera is in Chapter 5. The weather page an observer reads is in Section 4b.

Placement looks for a free interval in which the whole estimated session can run. The estimate is the imaging time plus overhead. For a deep-sky session or a project sub-session, the base overhead is 15 minutes when the imaging itself is under one hour, and 50 minutes when the imaging is one hour or longer. Cooling adds 10 minutes unless the session was submitted with No Cooling. Each filter after the first adds 5 minutes. Dithering adds 5 minutes on a single deep-sky session. If the planned block crosses the meridian, 15 minutes are added for the flip. A variable-star session uses the chosen block length plus 30 minutes of overhead, plus 10 minutes when cooling is enabled, plus 15 minutes when the block crosses the meridian. An exoplanet session uses the transit window, padded by 30 minutes before ingress and 10 minutes after egress. The form that collects cooling, filters, and dithering is in Section 4c.

The target must remain at or above the site’s minimum altitude for the entire estimated session. The default minimum is 30 degrees. Administrators can change that floor in Automatic Scheduling Customization. For details, see Section 6g. Altitude is sampled across the window, so a target that is high enough at the start and too low before the end is left unplaced.

Weather coverage uses the forecast for the observatory’s coordinates. By default, at least 90 percent of the session window must fall inside weather-permitted time. A session may span more than one clear spell if that coverage still holds. Administrators can raise or lower the required percentage in Section 6g. Some precipitation and snowfall conditions close the whole night, including hours outside a single session. Where a site runs the all-sky camera, that camera also contributes to the safety checks. For details, see Chapter 5.

Moon avoidance applies to deep-sky work when the site has left it on, which is the default. The required separation depends on the filter and on the age of the Moon. At full Moon the required separation is 110 degrees for luminance, red, green, and blue, 95 degrees for OIII, 65 degrees for SII, and 55 degrees for H-alpha. The requirement eases as the Moon wanes toward new, and it is halved when the Moon is above the horizon but lower than 10 degrees. A Moon below the horizon does not block the filter. The check is applied across the session window, so a target that is clear of the Moon at dusk can still fail if the Moon later moves too close. Variable-star and exoplanet sessions are exempt from moon avoidance. If only some filters in a plan remain usable, the scheduler may use a narrower window. Turning moon avoidance off is in Section 6g.

Closed windows remove time that the administrator has reserved. Emergency STOP removes automatic delivery until an administrator clears it. Work that is already in progress occupies its interval, and an active project may reserve the time when its target is high enough so that another request does not take the only usable window. Other requests may still use genuine gaps. Current Sessions order is the priority the scheduler respects when sessions compete. An administrator can change that order, as described in Section 6d. A session that cannot be placed stays unplaced and keeps a reason, which Remote shows as described in Section 4c. Inside project planning, a sub-session may take the frames that fit a viable clear window and leave the rest for a later night.

Project Mode changes the shape of the work. The project stores the total plan and the frames still remaining. Each night, reconcile schedules sub-sessions for the frames that can still be taken. A mosaic does the same for each panel. When a sub-session finishes, the remaining counts fall, and the next night continues from what is left. For Output Type Raw, each completed sub-session reduces the remaining count by the frames planned for that night. For Accepted Raw, the reduction uses the number of accepted lights reported after end-of-session grading on the observatory PC, which may be lower than the plan if some frames were rejected. Until that grading upload arrives, the scheduler does not treat the night as ready to replan more sub-sessions for the same work. A failed sub-session can hold the project for the rest of that night until an operator acts. Turning Project Mode on is in Section 4c. Editing a project is in Section 4d.

A site that has never changed Automatic Scheduling Customization uses moon avoidance on, a 30 degree altitude floor, and 90 percent weather coverage. Section 6g describes how an administrator changes those three values.


## Chapter 4. How to Use

When you first visit the PAN website, click Log In in the upper right corner and then choose Sign Up. The form, titled Create An Account, asks for your first.

<a id="how-to-use-sign-up"></a>

### Sign Up

_When you first visit the PAN website, click Log In in the upper right corner and then choose Sign Up. The form, titled Create An Account, asks for your first name, last name._


When you first visit the PAN website, click Log In in the upper right corner and then choose Sign Up. The form, titled Create An Account, asks for your first name, last name, username, email address, password, and password confirmation. The username must be 3 to 32 characters and may contain letters, numbers, periods, underscores, and hyphens. The password must be at least 8 characters.

On the same form you choose an affiliation: an observatory in the catalog, or Continue As Guest. An affiliation tells the network which observatory you belong to. A guest account is for people who are not members of a catalog observatory and who intend to use a site that has opened itself to guests. The membership rules, guest access, and approval requests are in Chapter 2.

After a successful sign-up, PAN signs you in and sends a verification message to the email address you entered. You can open the site immediately. Submitting an imaging session requires a verified address. The verification link expires after 24 hours. If the message does not arrive, Account and Remote both offer a way to send it again. The verification message is also described in Section 4e. If you chose an observatory and your email does not match that site’s auto-join rule, your membership stays pending until an administrator approves it. You can still sign in while that request is waiting. For details, see Chapter 2.

If you already have an account, use Log In with either your email address or your username.


<a id="how-to-use-site-switch-weather-and-plan"></a>

### Site Switch, Weather, and Plan

_An observing night starts by choosing the observatory you intend to use. The control in the upper right of the header is the site switch. Until a site is chosen, Weather, Plan._


An observing night starts by choosing the observatory you intend to use. The control in the upper right of the header is the site switch. Until a site is chosen, Weather, Plan, and Remote stay closed, because each of those tools depends on one observatory’s sky, clock, and queue. The switch lists the observatories in the catalog. What a selected site means for membership and access is in Chapter 2.

After the site is selected, open Tools and then Weather. Weather is a page customized for the selected observatory. It presents the conditions that belong to that site: the current temperature, humidity, cloud cover, and wind, the Moon’s phase, illumination, moonrise, and moonset, the quality of the coming night hour by hour as Good, Fair, or Poor, and a radar map. Where the observatory provides them, the same page also shows that site’s own sky views, such as an all-sky camera or satellite cloud imagery. The all-sky camera is described in Chapter 5. Tonight’s Schedule on Remote and the night ribbon in Plan show the weather coloring for the hours you are about to use. The scheduler uses the same forecast when it places a session and again before the sequence is delivered. For details, see Chapter 3.

Plan is the atlas. Open Tools and then Plan after the site is selected. The page has two modes, Atlas and Framing.

In Atlas you can move freely across the sky. The survey switch changes the imagery behind the stars. Classic shows the familiar DSS color sky. Hα only shows hydrogen emission from the Northern Sky Narrowband Survey. HBR combines that hydrogen emission with blue and red continuum. OHS shows oxygen, hydrogen, and sulfur emission. Coverage and appearance depend on the survey data available for that part of the sky. Clicking a target opens its information panel, with the name and the details the atlas knows for that object. The time control moves the sky to another moment, so you can see where a target will stand later in the night. The ribbon along the night marks civil dusk, nautical dusk, astronomical darkness, and the matching dawn times, and it carries the weather coloring for those hours.

Framing locks the view to the camera’s field. The field itself comes from the rig recorded for that observatory. For details, see Section 6i. You can drag the frame, rotate it, and place it on the part of the target you want to record. When the target is larger than one field, Mosaic builds a set of panels. A grid mosaic uses rows, columns, and overlap. A custom mosaic lets you place panels yourself. The overlays show how those panels sit on the sky. When the framing is ready, Send to Remote, or Send mosaic when more than one panel is present, carries the target, the coordinates, and the framing into the Remote form. You still review the session there before you submit it. Submitting is in Section 4c.


<a id="how-to-use-submit-your-session"></a>

### Submit Your Session

_Remote is the center of the system. After you have chosen a site and, if you wish, prepared a target in Plan, you finish the request in New Imaging Session and submit it. You must._


Remote is the center of the system. After you have chosen a site and, if you wish, prepared a target in Plan, you finish the request in New Imaging Session and submit it. You must be signed in, your email must be verified, and the selected observatory must allow you to image. If any of those conditions is missing, Remote says so above the form. Membership and access are in Chapter 2. Sign-up and verification are in Section 4a.

The form begins with Session Type. Deep Sky Object is the ordinary imaging path. Variable Star is for photometric monitoring. Exoplanet is for a transit window taken from the catalog.

For a deep-sky session, Project Mode decides how the request is held. Off means the whole exposure plan has to fit inside one night. On keeps the remaining frames and schedules later sub-sessions until the plan is complete. Mosaic On is the panel path. A mosaic sent from Plan arrives with Mosaic On, because the panels are observed as a set. You can also turn Mosaic On on Remote and prepare the panels there. How a project continues across nights is in Chapter 3.

The target can be typed by name or filled from Plan. Catalog lookup resolves a recognized object to coordinates. You may also enter right ascension and declination directly. Each filter row records the filter, the exposure length, and the number of frames. A deep-sky plan may contain several filters. Variable-star and exoplanet sessions use the green channel and their own timing controls. A variable-star session asks for a duration in half-hour steps and a frame interval. An exoplanet session uses the catalog transit, including the padded window around ingress and egress, and a frame interval of its own. The padding and the duration estimate are in Chapter 3.

Dithering is available for deep-sky sessions, with On and Off. Output Type for deep-sky sessions is Raw or Accepted Raw; variable-star and exoplanet sessions offer Raw or None. Raw uploads every new light frame from the session as a ZIP archive, with no quality filter. Accepted Raw runs an end-of-session frame evaluation on the observatory PC and uploads only the lights that pass; rejected frames stay on the observatory computer and are not in the download. None skips product upload on variable-star and exoplanet sessions. Accepted Raw is available only for deep-sky sessions, including Project Mode and mosaic projects; the same choice applies to every sub-session in that project. What you receive and how project progress is counted are in Section 4g and Chapter 3. Camera Temperature offers −10°C, 0°C, and No Cooling. When the ambient temperature is above 20°C, −10°C is unavailable. Estimated duration under the form includes the imaging time and the overhead for the session. For a deep-sky plan, that overhead covers the base setup allowance, cooling unless No Cooling is chosen, each filter after the first, and dithering on a single session. A variable-star estimate also includes the meridian allowance when the block that begins at nautical dusk would cross the meridian. For the full scheduling estimate, including the meridian flip on the placed window, see Chapter 3.

Tonight’s Schedule sits beside the form. It shows the selected observatory’s night, the weather coloring, and the sessions that already hold time. Current Sessions lists the requests for that observatory. Start Session submits the form. Save Session stores the plan on your Account page without submitting it. Saved plans are described in Section 4h. PAN places the request if a window is available, and the observatory receives the sequence when the delivery checks pass. If the request cannot be placed, Remote keeps the reason. Placement and delivery are in Chapter 3.

Some sessions wait for an administrator before they can be scheduled. A member’s project that exceeds the site’s project duration limit is one such case. Guest and visiting sessions follow the approval rule of that observatory. Remote tells you when a submission is waiting for that approval. For details, see Chapter 2.


<a id="how-to-use-edit-session"></a>

### Edit Session

_A submitted session can still be changed while it is pending or scheduled. The member who submitted the session, or an administrator, opens it on Current Sessions and chooses Edit session._


A submitted session can still be changed while it is pending or scheduled. The member who submitted the session, or an administrator, opens it on Current Sessions and chooses Edit session. The form then returns with the values that were submitted, including the target, filters, cooling, and, for a deep-sky session, Project Mode. Revise those values and choose Finish Editing. After the observatory has started the run, the session can no longer be edited, and Remote refuses the edit.

Editing a normal deep-sky session into Project Mode turns that request into a multi-night project. PAN creates the project record at that moment and schedules the remaining work from the edited plan. Editing an existing project replaces the pending plan and keeps any sub-session that has already completed, failed, or started. A project that has already begun stays with the plan that is already underway. Project scheduling is in Chapter 3. The original submission form is in Section 4c.


<a id="how-to-use-email"></a>

### Email

PAN sends email when something changes and you may not be watching the website.

The first message is account verification. It is sent when the account is created, and it can be sent again from Account or Remote. The link confirms the address. Imaging opens after that confirmation. Sign-up is in Section 4a. Account is in Section 4h.

When the observatory has received the NINA sequence and the session is underway, PAN emails the person who submitted it. The message names the target, the session ID, and the local start time, and it points back to Remote so the run can be followed there. Live progress is in Section 4f. For a project, the target name includes the sub-session, such as Session 2, or Session 1-3 for a mosaic panel.

When a session finishes successfully, PAN sends a completion message with the target, the session ID, and the local completion time. A project completion can include the frame progress for each filter, and it says when that completion also finishes the whole project. The message directs the observer back to Remote to check the result and download the files. Downloading is in Section 4g.

When a session fails, PAN sends a failure message with the same identifying details. The cause is read on Remote. If the failure needs a person at the observatory, contact that site’s administrator as described in Section 4i.

Administrators receive a separate alert when the website stops receiving heartbeats from an observatory agent. That message goes to the administrators of the affected site and asks them to check the observatory, power, network, and agent. Observatory status is in Section 6e.


<a id="how-to-use-live-progress"></a>

### Live Progress

_When a session starts, the member who submitted it, or an administrator, can choose Check progress on Current Sessions. That opens the live monitor._


When a session starts, the member who submitted it, or an administrator, can choose Check progress on Current Sessions. That opens the live monitor. Session detail lists the session name, the session code, the submission time, the coordinates, the estimated duration, the output, the contact, the imaging plan, dithering, and the camera temperature target. The terminal shows the steps the observatory reports as NINA works. The session itself is submitted as described in Section 4c.

The latest image appears when the observatory has uploaded a preview. Until the first frame arrives, that pane says “No image yet.” The telescope pane shows the current pointing, including the three-dimensional view of where the mount is aimed. Precipitation radar is on the monitor. The remaining sky pane shows the all-sky camera when the selected observatory provides that camera, and otherwise shows live weather for the site. The camera is described in Chapter 5. Weather is described in Section 4b. Back to Remote returns you to the queue.

Live Progress does not label individual frames as accepted or rejected. That grading happens only after the session ends on the observatory computer. For a project with Accepted Raw, Check progress on the project lists frame totals as accepted counts once each sub-session’s grading has been uploaded, not while NINA is still exposing.

If the page is empty while Tonight’s Schedule shows a live session, confirm that the header still shows the same observatory and that the agent is connected. If the image stops changing in the middle of an exposure, the observatory computer and NINA are the next place to look. When a session fails, see Section 4i.


<a id="how-to-use-data"></a>

### Data

_When imaging finishes, the observatory packs the session files into a ZIP archive and uploads that archive to PAN’s cloud storage. Each observatory writes into its own storage, so._


When imaging finishes, the observatory uploads the session product to PAN’s cloud storage. For Output Type Raw, that product is a ZIP of the new light frames from the run. For Accepted Raw deep-sky sessions, the observatory grades lights after NINA ends, then uploads a ZIP containing only the accepted frames. Each observatory writes into its own storage, so the files from one site stay apart from the files of another. Site storage is part of the catalog described in Chapter 2. After the upload is available, the session on Current Sessions offers Download file to the member who submitted the session and to an administrator. A single session downloads at once. A project opens Select session to download, and you choose the finished sub-session.

The download is the archive of that session when a ZIP was stored. If Download file is not yet offered, the upload is still in progress or the session produced no stored archive. Accepted Raw may finish with no ZIP when every light was rejected; Remote then explains that no valid frames were accepted. If grading cannot complete on the observatory PC, the site may register a failed evaluation signal instead of a ZIP, and Remote asks you to contact the observatory. A failed session may still offer a download when files were saved before the failure. A failed session is also covered in Section 4i.

The Data page, under About, is the gallery of images chosen for display. The session download is how you receive the files from a completed run.


<a id="how-to-use-account-page"></a>

### Account Page

_A member’s Account page is the personal record of the account and of that member’s sessions. Account Info shows the email address, username, first name, last name, and role._


A member’s Account page is the personal record of the account and of that member’s sessions. Account Info shows the email address, username, first name, last name, and role. Update Info changes the email, username, and name. The same form can set a new password, and it asks for the current password before it saves. Leaving the new password blank keeps the current one. Changing the email starts verification again, and Account then offers Resend verification email. Verification is also described in Section 4a and Section 4e. Log out ends the session on this browser.

If membership is still waiting for approval, Account says so and names the observatory. For details, see Chapter 2. If the email is not yet verified, Account is also where the verification message can be sent again.

My Sessions contains Saved Sessions and Session History. Saved Sessions holds observing plans that were stored from Remote with Save Session, as described in Section 4c, so the same target and exposure plan can be loaded again later. Session History lists the sessions this account has submitted, with their outcomes.


<a id="how-to-use-when-something-looks-wrong"></a>

### When something looks wrong

_If your session fails, contact an administrator of the observatory you were using. Do that promptly, especially if the failure happened while the telescope was running. Open About._


If your session fails, contact an administrator of the observatory you were using. Do that promptly, especially if the failure happened while the telescope was running. Open About and then Team. That page is where the network publishes the people responsible for each observatory and the way to reach them.

Before you write, note the observatory, the target, the session code, the local time, and what Remote or Check progress showed. Live progress is in Section 4f. Failure mail is in Section 4e.


## Chapter 5. All Sky Camera

The all-sky camera is the wide-field camera that looks at the whole sky above the observatory. PAN uses it as a live view and as one of the inputs to the.

The all-sky camera is the wide-field camera that looks at the whole sky above the observatory. PAN uses it as a live view and as one of the inputs to the weather and safety checks at a site that runs the service. A site that schedules from the forecast alone follows the weather rules in Chapter 3.

The hardware is a ZWO ASI662MC with a fisheye lens. The camera and its Raspberry Pi are housed together in one enclosure at the observatory. The Pi runs the camera service. That service connects to the camera through the ASI SDK, serves a live stream, captures frames on the selected schedule, and reports status back to the website. Exposure and white balance can be adjusted automatically so that daytime, twilight, and night frames remain usable.

ASC AI is the sky model PAN developed for this camera, and it runs as part of the all-sky camera service. The model reads each frame and decides whether the sky is clear or cloudy, and whether rain is present. The Raspberry Pi runs that assessment and reports the result with the camera status. When the reading is usable, the sky is accepted only if ASC AI reports a clear sky and no rain. Wind and precipitation are still checked from the forecast. Rain found by ASC AI keeps the site from being ready. Between nautical dusk and nautical dawn, rain detected at a confidence of at least 99 percent can also engage Emergency STOP. Emergency STOP is described in Section 6b. A stop engaged for weather safety can be released after the conditions stay clear. If the assessment is unavailable, stale, or paused because the camera is running a capture sequence, the weather check uses the forecast instead, as described in Chapter 3.

ASC AI was built through a long effort of labeling and evaluation on frames from this camera. Each training frame was marked for sky and for rain, and the work kept separate sets for training, validation, and the benchmark. The released model is ASC AI v2. It combines two image models. One reads the complete camera frame. The other reads a center crop of that frame. Their probabilities are combined before the decision, and the full-frame model carries three quarters of the weight. On the 269-frame benchmark recorded with that release, the combined decision was correct on 96.7 percent of the frames, and both the sky decision and the rain decision were correct on 97.8 percent of the frames. That benchmark was kept out of training and out of the choice of the blend.

The Pi captures, streams, and assesses the sky. The website shows the live view on the weather page, on the progress monitor, and on the administrator’s All Sky Camera Control panel. Those surfaces are in Section 4b, Section 4f, and Section 6k. The safety logic can consult ASC AI together with the forecast, wind, and storm observations when it decides whether the observatory is ready. That decision feeds Observatory Status, described in Section 6e, and the delivery checks in Chapter 3.

The camera is an observing aid and a safety input. The platform treats the camera reading as unusable when the camera cannot be reached, the sky assessment fails, the reading is stale, or the camera is running a capture sequence. In those cases the weather check uses the forecast, as described in Chapter 3. PAN does not compare successive frames to decide that the live view has frozen. If the stream is dark or frozen, an administrator looks at the live view and checks the Pi, the USB connection, and the camera mode. The administrator controls are in Section 6k.


## Chapter 6. Observatory Administration

An administrator uses the same Account page, with additional panels for running the observatory. The member panels remain: Account Info, Saved Sessions, and.

<a id="administration-account-page"></a>

### Account Page

_An administrator uses the same Account page, with additional panels for running the observatory. The member panels remain: Account Info, Saved Sessions, and Session History, as._


An administrator uses the same Account page, with additional panels for running the observatory. The member panels remain: Account Info, Saved Sessions, and Session History, as described in Section 4h. Around them, the administrator sees Emergency STOP, Schedule Control, Session Control, Observatory Status, Log, Automatic Scheduling Customization, Access Control, Imaging Equipment, and the member list for the site. A site administrator sees that site’s members. A network administrator can see every member. When the observatory uses the all-sky camera service, the page also shows All Sky Camera Control. Membership requests, guest approvals, and projects that exceed the site’s duration limit are described in Chapter 2.

Before changing a stop, a closure, or a scheduling threshold, confirm that the header shows the observatory you mean to operate. A network administrator can switch sites. A site administrator works within the site they administer. The later sections of this chapter describe each panel. The scheduling rules those panels influence are in Chapter 3, and the membership rules are in Chapter 2.


<a id="administration-emergency-stop"></a>

### Emergency STOP

_Emergency STOP is the immediate halt for automated imaging at the selected observatory. The button reads Emergency STOP while the site is idle, STOPPING while the halt is in._


Emergency STOP is the immediate halt for automated imaging at the selected observatory. The button reads Emergency STOP while the site is idle, STOPPING while the halt is in progress, and STOPPED once the site is held. Engaging it blocks new automatic deliveries and leaves the observatory in manual mode with the status Closed -- Observatory Maintenance. The hold stays in force until an administrator clears it. Use it when the site is unsafe, when weather has turned, or when automation must stop now. The effect on scheduling and delivery is in Chapter 3.

A closed window is planned dark time, and that control is in Section 6c. Emergency STOP is the halt for the moment when automation must not continue.

If a sequence is already running in NINA, Emergency STOP still applies. The agent sees the stop while that sequence is running, stops NINA, keeps the frames already captured, and then runs the emergency sequence, which closes the dome shutter. The button stays on STOPPING until that halt has finished, and then reads STOPPED. If the agent cannot be reached, the platform still blocks new deliveries, and it cannot itself stop a sequence that is already running on the observatory computer. The job the agent receives is described in Chapter 8.

Clearing the stop is a deliberate return to operation. On Observatory Status, leaving manual mode or leaving Closed -- Observatory Maintenance clears the STOPPED lock. Observatory Status is in Section 6e. Confirm with the person responsible for the site that the roof, the weather, and the equipment are safe before you do that. Emergency STOP also disables Run in Session Control. Session Control is in Section 6d.


<a id="administration-schedule-control"></a>

### Schedule Control

_Schedule Control closes the observatory for a chosen interval tonight. The administrator enters a description, a start time, and an end time as HH:MM, then chooses Add closed._


Schedule Control closes the observatory for a chosen interval tonight. The administrator enters a description, a start time, and an end time as HH:MM, then chooses Add closed window. The description is required. The times must fall inside tonight’s control window, from 4:00 PM to 8:00 AM. Existing closed windows are listed with their times and descriptions, and Remove takes a window off when the site is ready to reopen.

During a closed window, PAN places no automatic work in that interval and sends the observatory no sequence for that time. How closed time affects placement is in Chapter 3. People at the observatory can still operate the telescope locally, outside PAN, if the site chooses to do so. The description should say why the window exists, so members who see an empty schedule understand that the darkness was intentional. For an immediate halt, see Section 6b.


<a id="administration-session-control"></a>

### Session Control

_Session Control lists the active sessions for the observatory and gives the administrator a small set of actions. Run is available for a pending, scheduled, or planned session._


Session Control lists the active sessions for the observatory and gives the administrator a small set of actions. Run is available for a pending, scheduled, or planned session, and it is disabled while Emergency STOP is blocking the site. Emergency STOP is in Section 6b. Hold is available for those same waiting states. When a session is on hold, the same button reads Unhold. Complete and Fail mark the outcome when the administrator is closing the record by hand. In progress is available only for a session that is already marked failed. Delete removes the session.

An administrator can also change priority on Current Sessions. Move appears for an administrator of that site. Completed, failed, and in-progress sessions stay where they are. Current Sessions order is the priority the scheduler respects. For details, see Chapter 3.

Read the session’s current status before using these actions, and coordinate with the person at the observatory before forcing a run. A session that failed for a real equipment or weather reason should be understood before it is returned to the active list. What the observer sees after a failure is in Section 4i.


<a id="administration-observatory-status"></a>

### Observatory Status

_Observatory Status shows the operating mode and the current status of the site. The mode is Auto or Manual. In Auto, the platform updates the status from the live safety and._


Observatory Status shows the operating mode and the current status of the site. The mode is Auto or Manual. In Auto, the platform updates the status from the weather checks, the observing hours, and the agent heartbeat. In Manual, the administrator sets the status directly. The weather checks are described in Chapter 3. The disconnected alert sent to administrators is in Section 4e.

The statuses are Ready, Busy -- In Use, Disconnected, Closed -- Weather Not Permitted, Closed -- Daytime, and Closed -- Observatory Maintenance. Ready means the site may accept automatic work. Busy means a session is using the observatory. Disconnected means the platform is not hearing from the agent. At night, that status appears after 90 seconds without a heartbeat. By day, the agent may be silent for up to 25 minutes before the site is marked Disconnected, because the agent polls less often. While the site is Disconnected, no new sequence is delivered. A sequence that is already running in NINA continues on the observatory computer. The session stays in progress on the website until a completion report arrives, until the agent later reports that NINA has stopped and no completion report follows within 45 seconds, or until an administrator marks the outcome in Session Control. Session Control is in Section 6d. The closed statuses say why automatic observing is stopped: the weather gate has refused the night, the site is outside its observing hours, or the observatory is in maintenance.

Engaging Emergency STOP leaves the site in Manual and Closed -- Observatory Maintenance. For details, see Section 6b. Change that status when the observatory is ready. Returning the site to Auto, or leaving the maintenance status, is also how the STOPPED lock is cleared.


<a id="administration-log"></a>

### Log

_Log is the administrator’s activity record for the site. It lists the time, the kind of event, and the message, including submissions, schedule changes, stops, approvals, and._


Log is the administrator’s activity record for the site. It lists the time, the kind of event, and the message, including submissions, schedule changes, stops, approvals, and session outcomes. Export downloads the current log as a CSV file, with the time in UTC, so the record can be kept or read outside the website.

The log is the first place to look when a member asks what happened to a session or when an administrator needs to know who changed a closure, a stop, or a scheduling threshold. It records what the platform did. Questions about a device or a sequence that failed on the observatory computer are answered from the NINA logs on that computer. The observer’s view of a failure is in Section 4i.


<a id="administration-automatic-scheduling-customization"></a>

### Automatic Scheduling Customization

_Automatic Scheduling Customization lets each observatory set three scheduling values. Moon avoidance can be turned on or off. The default is on. The minimum altitude is a number._


Automatic Scheduling Customization lets each observatory set three scheduling values. Moon avoidance can be turned on or off. The default is on. The minimum altitude is a number of degrees, and the default is 30. The weather coverage requirement is a percentage of the session window, and the default is 90. The rules those values feed are in Chapter 3.

These values are stored for the site and are applied when sessions are placed and again when a sequence is delivered. Raising the altitude or the coverage makes placement stricter. Lowering them lets lower targets or less certain weather through. Turning moon avoidance off allows deep-sky work closer to the Moon than the default rules permit. Change one value at a time when you can, tell the operators, and watch a few nights before changing another. A site that leaves this panel unchanged keeps the defaults in Chapter 3.


<a id="administration-access-control"></a>

### Access Control

_Access Control is where an observatory decides who may use its telescope. The membership and guest rules behind these choices are in Chapter 2. This panel is where the choice is._


Access Control is where an observatory decides who may use its telescope. The membership and guest rules behind these choices are in Chapter 2. This panel is where the choice is made.

Open to Guest can be Open or Closed. When it is open, Guest sessions can be Direct access, Always approve, or Free under limit. Direct access lets an eligible guest submit without a separate grant. Always approve holds every guest session for an administrator. Free under limit lets shorter guest sessions proceed and holds a session that exceeds the hour limit.

Open to other observatories’ members can likewise be Open or Closed. When it is open, Which observatories is All or Specific. Specific then lists the other catalog sites so the administrator can choose which of them may visit. Other members’ sessions uses the same three choices: Direct access, Always approve, or Free under limit.

Own members project duration limit is the hour threshold above which a member’s project waits for approval. The platform default is 30 hours until a site sets another value. Auto-join email suffixes lists the email endings that become members of this site at sign-up without a separate membership request. An ending is written with the at sign and the observatory’s mail domain. Save stores the panel. Changing these settings affects new submissions and new sign-ups. Sign-up is in Section 4a. A waiting submission is described in Section 4c.


<a id="administration-imaging-equipment"></a>

### Imaging Equipment

_Imaging Equipment records the rig that Plan uses to draw the camera frame. Framing is in Section 4b. A site can keep more than one rig. Add Rig creates another record. Each rig._


Imaging Equipment records the rig that Plan uses to draw the camera frame. Framing is in Section 4b. A site can keep more than one rig. Add Rig creates another record. Each rig has a name, focal length in millimetres, pixel size in micrometres, sensor width and height in pixels, and field rotation in degrees. Save stores the selected rig. Delete Rig removes it.

Plate-solve image accepts a picture or a FITS file and fills the remaining fields from the solved result. The administrator still reviews those fields and saves them. Camera, mount, and filter control stay on the observatory computer, in NINA. When the optics or the camera change, update the rig so Framing shows the field that the telescope will record.


<a id="administration-members"></a>

### Members

_The member panel lists the people who belong to the administrator’s site, under the name of that observatory. A network administrator can switch the list to every member. Each row._


The member panel lists the people who belong to the administrator’s site, under the name of that observatory. A network administrator can switch the list to every member. Each row shows the name and the roles. Check Info opens the first name, last name, username, email, role, whether the email is verified, the date the person became a member, and the affiliations. Edit Info changes the site role and can mark the email Verified or Not verified. The person’s name, username, and email stay as that member set them on Account, described in Section 4h. Remove takes the person off the site. If that was their last observatory, the account becomes a guest. A network administrator can permanently delete an account, and the panel asks for confirmation before either removal. Roles and affiliation are in Chapter 2.

Use the role change when someone should be able to stop the observatory, close a window, or approve members. An administrator’s own row is left unchanged from this panel. Approvals themselves are described in Chapter 2. The controls that create those approvals are in Section 6h.


<a id="administration-all-sky-camera-control"></a>

### All Sky Camera Control

_All Sky Camera Control appears for an observatory that uses the all-sky camera service PAN provides. The panel shows the live view, a histogram, and the camera mode. The modes are._


All Sky Camera Control appears for an observatory that uses the all-sky camera service PAN provides. The panel shows the live view, a histogram, and the camera mode. The modes are Stream, Auto, half hour, Hour, and Off. If the camera is running a capture sequence, the preview reads “All Sky Camera Is Executing A Sequence.”

Camera Settings holds Gain, Gamma, Video Exp, Photo Exp, WB R, and WB B. In Auto, half hour, and Hour, those camera settings are managed by the service and the panel shows the recent tuning history. Sequence Settings starts and stops a capture sequence, with the frame count, interval, gain, gamma, exposure, and folder name. The camera hardware and the software that runs it are in Chapter 5. Where members see the live view is in Section 4b and Section 4f.


## Chapter 7. Observatory Integration

New observatories join PAN through a guided integration carried out by the PAN team. Observatories differ in hardware, roof control, network rules, and local.

New observatories join PAN through a guided integration carried out by the PAN team. Observatories differ in hardware, roof control, network rules, and local practice, so this step is a customized service. The PAN team adds the site to the catalog.

The team registers the site’s identity: name, time zone, coordinates, elevation, schedule hours, storm-alert source, and storage prefix. Those fields are the catalog described in Chapter 2. The new site receives its own queue and its own data namespace, so its nights stay separate from every other observatory. The team installs the local agent described in Chapter 8, installs the NINA plugin used for mount pointing and the safety monitor, and makes the code changes the site’s hardware requires. Validation then checks that the switch shows the site, that clocks and weather follow the site’s location, that a test session enters the correct queue, that the agent polls as that site, and that a supervised delivery reaches NINA. The first nights stay attended even when the sky is clear.

A site is ready for this work when it has a Windows computer that can run NINA and the agent, outbound network access to the platform, known coordinates and time zone, and people who can look after the roof, the power, and Emergency STOP. Emergency STOP is in Section 6b. Hardware support follows what NINA can already operate at that observatory. PAN delivers sequences and receives progress. Device drivers remain the ones that observatory already uses.


## Chapter 8. Developer

Technical architecture: platform services, signed NINA jobs, the Windows agent, Accepted Raw frame evaluation, and how to ship changes safely.

<a id="developer-developer"></a>

### Developer

_Technical architecture for engineers: where decisions run, how data is stored, and how the observatory software talks to the platform._


Earlier chapters describe what PAN does for members and operators. This chapter describes how it is built. Product rules for scheduling live in Chapter 3; administration in Chapter 6; the all-sky stack in Chapter 5; onboarding a new dome in Chapter 7.

Two runtimes cooperate. The hosted web application (Next.js on Vercel) owns site-scoped HTTP APIs, scheduling, weather gates, delivery decisions, and member state. The observatory Windows host runs NINA, the polling agent, optional frame evaluation, and uploads to object storage. A Vercel deploy never upgrades the agent—when the job contract or grading behavior changes, update observatory files before the next unattended night.

### Topics in this chapter


- Platform and data — stores, site scoping, what lives where
- Signed jobs and NINA sequences — job envelope version 7, HMAC, local templates
- NINA agent — poll loop, session lifecycle, uploads, failure sentinels
- Frame evaluation (Accepted Raw) — metrics, graders, agent integration
- Testing and deployment — what to run before you ship


<a id="developer-platform-and-data"></a>

### Platform and Data

_Next.js services, Redis hot state, Postgres policies, and R2 archives keyed by observatory._


The public app is Next.js 14 with React and TypeScript. Dashboard routes cover Weather, Plan, Remote, Account, and administrator tools. Imaging logic under the application API layer reads and writes site-scoped keys so Pomfret and Cygnus cannot cross-contaminate queues or clocks.

### Site identity on every request


Browsers and the agent identify the observatory with the site query parameter, the X-Observatory-Site header, or a site cookie. Server helpers resolve that into coordinates, timezone, Redis namespaces, and R2 prefixes. Missing site context must not silently default to the wrong dome in new code—Pomfret still has legacy unprefixed Redis keys; other sites use site-prefixed keys.

### Two speeds of storage


- Redis (Upstash) — queue rows, project nights, session board, audit trail, NINA delivery state, and other night-hot imaging data
- Postgres (Neon) — accounts, memberships, site access policy, scheduling customization, and other durable policy
- Cloudflare R2 — session ZIPs, previews, gallery objects under a per-site prefix; the agent uploads with site-scoped credentials from the observatory host


Members authenticate with an HTTP-only session cookie. The agent authenticates with IMAGING_QUEUE_SECRET on imaging routes (same secret family the server uses to sign jobs). Those are separate trust domains from human login.

### Scheduling and delivery stay server-side


Reconcile, tonight weather prediction, moon and altitude gates, and the final delivery check before a job is offered all execute on the platform. The agent does not re-decide weather or roof policy for a job that has already been released; it builds, runs, grades, and uploads.


<a id="developer-signed-jobs-and-sequences"></a>

### Signed Jobs and NINA Sequences

_The server ships a PomfretAstroJob JSON envelope; the observatory verifies HMAC and materializes NINA sequence JSON from frozen templates._


PAN does not push a finished NINA sequence from the cloud. The poll endpoint returns JSON wrapping PomfretAstroJob: kind pomfret-nina-job, version 7, command (run, estop, or end_night), queueId, siteId, issuedAt, and command-specific fields. Run jobs carry params (target, filters, exposures, output mode, project metadata, and template-specific options). ESTOP and end-night carry Discord text and triggers for the template builders.

### Signing and verification


When IMAGING_QUEUE_SECRET is set on the server, the platform signs the job object with HMAC-SHA256 over a stable JSON serialization (sorted object keys, deterministic arrays). The signature field is excluded from the signed payload. The agent and nina_sequence_builder verify with the same secret before materialize_job runs; a mismatch aborts load so a tampered or stale envelope never reaches NINA.

> **Note:** If the secret is unset in a dev environment, signing is skipped on both sides—production must always sign.


### Materialization


materialize_poll_payload parses the poll response. When it sees PomfretAstroJob, it verifies (if configured), then build_run_sequence, build_estop_sequence, or build_end_night_sequence fills frozen files under observatory/nina_templates/ (classic DSO including multi-filter, variable star, exoplanet, emergency stop, end night). HTTP basic credentials for NINA progress callbacks may be embedded from the job or from server env when serializing the job.

### Fingerprint and duplicate suppression


After materialization the agent hashes sequence bytes to avoid relaunching identical JSON on every poll. Job fingerprints also tie R2 folder names when the sequence JSON lacks an explicit session id. When the platform and agent job version diverge, upgrade both sides—version is part of the contract.


<a id="developer-nina-agent"></a>

### NINA Agent

_Windows polling service: reconcile hook, adaptive poll interval, NINA subprocess, post-session zip/R2 upload, and progress streaming._


observatory/nina_agent.py runs beside NINA on the observatory PC. It scopes every HTTPS call with OBSERVATORY_SITE_ID (query site= and X-Observatory-Site). Core URLs include the nina-sequence poll route and reconcile-queue-schedule so the platform can place work before the agent asks for it.

### Poll cadence and daylight idle


agent_poll_schedule shortens the interval during the observatory night and lengthens it in daylight so idle domes do not hammer the API. The agent may trigger reconcile when configured, then GET nina-sequence. ESTOP jobs preempt ordinary delivery; while NINA runs imaging, the main poll loop pauses and a tighter ESTOP poll can inject an interrupt sequence.

### Run lifecycle


1. Receive bytes from poll; if PomfretAstroJob, verify signature and write materialized sequence JSON
2. Launch NINA against that sequence (local paths in the agent CONFIG section)
3. While NINA runs: optional live previews for variable-star output modes; pulse running state to the platform
4. On exit: detect new FITS under the session output root, hand off to a background post-processing thread


### Output modes after NINA


- none — no upload (variable star / exoplanet paths that only stream progress)
- raw — zip all new light FITS and upload to R2, then report keys to session-files API
- accepted_raw — run frame evaluation first; only accepted lights go into the ZIP (see Frame Evaluation)


Upload uses boto3 with R2_* environment variables. The agent reports uploaded object keys and, for Accepted Raw, acceptedFramesByFilter counts so project remaining frames decrement on the platform.

### Accepted Raw failure sentinels


If grading dependencies are missing or grading throws, the agent uploads pomfret-frame-evaluation-failed.json instead of falling back to a full raw zip. If every light is rejected or suspect, it uploads a zero-valid-frames sentinel. Remote surfaces these to the member; operators should treat them as observatory-side actions, not as scheduling bugs.

### Frame-evaluation bootstrap


On startup the agent probes imports for pan_frame_eval.session_grader. Missing numpy, astropy, scipy, or photutils triggers a one-time pip install (pinned specs in the agent). The pan_frame_eval package must sit in observatory/pan_frame_eval next to the agent. Accepted Raw sessions retry bootstrap if the first import failed earlier in the process.

#### Related observatory software


- nina_sequence_builder.py — job verify + template merge
- nina_templates/ — frozen NINA JSON skeletons
- NINA plugin (MountTelemetry) — mount pointing and safety monitor samples to the platform
- camera_service.py on Raspberry Pi — all-sky stream and ASC inference (Chapter 5)


<a id="developer-frame-evaluation"></a>

### Frame Evaluation (Accepted Raw)

_On-site FITS quality grading: per-frame metrics, session batch rules, and what the agent uploads when output mode is Accepted Raw._


Accepted Raw is a DSO/project output mode (Chapter 4). After NINA finishes, the agent grades every new light-frame FITS before zipping. Only frames that pass session grading are archived and counted toward project progress. Variable-star and exoplanet modes do not use this path today.

### Package layout


observatory/pan_frame_eval is a small Python package copied with the agent. Production grading uses session_grader.grade_light_paths. A separate RollingGrader in grader.py implements sigma rules against recent accepted frames (Target Scheduler–style) and is exposed via CLI for experiments—not the path the agent calls after each session.

### Per-frame metrics


analyze_light_frame loads the 2-D FITS data, takes a central crop (default 65% of the field), optionally bins for speed, estimates background with sigma clipping, and runs DAOStarFinder-based detection (photutils). For up to 40 stars it computes half-flux radius (HFR) and eccentricity. FrameMetrics records star_count, median_hfr, median_eccentricity, background_median, background_std, and analysis_scale.

### Grouping and filename contract


grade_light_paths groups frames by filter name and exposure parsed from NINA-style filenames (pattern _Filter_+RA_Dec_300s_ in the basename). Each group is graded independently so mixed filter runs stay isolated.

### Short night versus long night


Groups with at most 14 frames use short_night rules: absolute eccentricity limits, HFR and star-count ratios against a reference pool, background ratios, and optional split when backgrounds form a bright tail (clouds) versus a darker cluster. Groups with more frames use long_night rules: session medians and MAD-based robust sigmas for HFR, stars, background, and eccentricity, with separate reject and suspect thresholds.

A frame marked rejected or suspect is excluded from the upload ZIP. The agent logs counts and sends accepted counts per filter to the platform. Long-night suspect frames (below hard reject but above suspect ratio) are also withheld from the ZIP—members see fewer frames than NINA acquired by design.

### Operator-facing outcomes


- Some lights accepted — ZIP contains accepted subset; project counters use acceptedFramesByFilter
- All lights rejected — zero-valid sentinel; no ZIP of lights
- Grading could not run — frame-evaluation-failed sentinel; contact observatory (dependencies or corrupt FITS)


> **Note:** Tuning grader thresholds is observatory-side configuration in SessionGraderConfig and GraderConfig defaults; changing them requires redeploying pan_frame_eval on the Windows host and communicating behavior to members.


<a id="developer-testing-and-deployment"></a>

### Testing and Deployment

_Automated regression on the web app and separate rollout for observatory binaries._


Web changes: Node 20, npm ci, npm run test:types, npm test, npm run build. Tests cover weather gates, planner edge cases, FIFO yield, site catalog rules, and documentation catalog integrity (including README sync with handbook.ts). Avoid pointing local tests at production Redis unless a script explicitly scopes to fixtures.

### Handbook and README


Product documentation is authored in lib/documentation/content/handbook.ts (and the Developer pages in developer.ts, merged into the handbook). After prose changes, run npm run docs:readme so GitHub README stays identical to the rendered handbook.

### Shipping order when contracts change


1. Bump NINA_AGENT_JOB_VERSION only when job shape or signing payload changes; update agent-job.ts and nina_sequence_builder.py together
2. Deploy Vercel production (npm run deploy) after tests pass
3. Copy updated observatory files (agent, pan_frame_eval, templates, plugin) to each dome and restart the agent service
4. Smoke-test poll, signature verify, and one short Accepted Raw session before a long project night


Version tags and GitHub Releases are operator communications—shipping main to Vercel without a release is valid for small fixes when behavior is unchanged for the agent.
