// Crib — push notifications.
//
// These are Firebase Cloud Functions, deployed separately from the static site (GitHub Pages only
// serves static files — it can't run them): `firebase deploy --only functions` from the repo root.
//
// Every alert belongs to a side of the app, Pregnancy or Baby, and is only sent while the household
// shows that side (Settings, "Pregnancy and Baby"). Pregnancy: name of the day, new week, notes,
// checklists, names. Baby: feeding due, feedings, sleep, diapers, health, milestones, Baby notes.
// The one exception is a new family member, which is announced whichever side shows.
//
// The gender-selection and name-picking logic below (hashString / mulberry32 / todayKey /
// NAME_SUGGESTIONS) is a DELIBERATE, EXACT copy of nameOfTheDay() from the main app
// (Crib - Baby Prep Planner.html). If you ever change how the app picks the name of the day,
// mirror that change here too, or the push notification and the in-app widget will disagree.

const { onSchedule } = require("firebase-functions/v2/scheduler");
const { onValueWritten } = require("firebase-functions/v2/database");
const logger = require("firebase-functions/logger");
const admin = require("firebase-admin");

admin.initializeApp();
const db = admin.database();

// EXACT copy of NAME_SUGGESTIONS from the main app (Crib - Baby Prep Planner.html) — 300 most
// popular names per gender from the SSA's official 2024 top-1000 ranking. If you ever refresh
// this list, update BOTH copies together so the push notification always matches the app.
const NAME_SUGGESTIONS = {
  Boy: [
        "Liam","Noah","Oliver","Theodore","James","Henry","Mateo","Elijah","Lucas","William",
        "Benjamin","Levi","Ezra","Sebastian","Jack","Daniel","Samuel","Michael","Ethan","Asher",
        "John","Hudson","Luca","Leo","Elias","Owen","Alexander","Dylan","Santiago","Julian",
        "David","Joseph","Matthew","Luke","Jackson","Maverick","Miles","Wyatt","Thomas","Isaac",
        "Jacob","Mason","Gabriel","Anthony","Carter","Logan","Aiden","Grayson","Caleb","Cooper",
        "Charles","Roman","Josiah","Ezekiel","Thiago","Isaiah","Joshua","Wesley","Jayden","Bennett",
        "Christopher","Nathan","Angel","Nolan","Waylon","Cameron","Brooks","Andrew","Beau","Weston",
        "Rowan","Adrian","Lincoln","Enzo","Ian","Kai","Christian","Axel","Aaron","Theo",
        "Silas","Walker","Jonathan","Leonardo","Everett","Micah","Ryan","August","Gael","Robert",
        "Jose","Eli","Jeremiah","Luka","Amir","Jaxon","Parker","Colton","Myles","Adam",
        "Atlas","Xavier","Easton","Jordan","Arthur","Landon","Austin","Dominic","Adriel","Damian",
        "Vincent","River","Emiliano","Jace","Archer","Lorenzo","Jameson","Nicholas","Emmett","Milo",
        "Harrison","Giovanni","Carson","George","Kayden","Jonah","Greyson","Hunter","Graham","Luis",
        "Declan","Sawyer","Jasper","Ryder","Carlos","Connor","Juan","Matteo","Dawson","Calvin",
        "Leon","Dean","Evan","Nathaniel","Diego","Arlo","Bryson","Jason","Malachi","Elliot",
        "Zion","Emilio","Ivan","Hayden","Stetson","Jude","Legend","Matias","Callum","Hayes",
        "Jett","Cole","Elliott","Jesus","Ace","Beckett","Alan","Beckham","Jayce","Braxton",
        "Jaxson","Amari","Chase","Rhett","Max","Charlie","Felix","Kingston","Judah","Antonio",
        "Emmanuel","Maxwell","Ryker","Alejandro","Nicolas","Barrett","Jesse","Ashton","Miguel","Brayden",
        "Tyler","Peter","Camden","Zachary","Tatum","Kevin","Andres","Finn","Justin","Tucker",
        "Bentley","Zayden","Messiah","Abraham","Alex","Adonis","Kaiden","Timothy","Knox","Tate",
        "Caden","Ayden","Nico","Victor","Maddox","Xander","Oscar","Colter","Joel","Abel",
        "Patrick","Rafael","Griffin","Brody","Jaziel","Rory","Eithan","Edward","Riley","Brandon",
        "Milan","Richard","Malakai","Ismael","Kyrie","Louis","Elian","Kairo","Cohen","Nash",
        "Grant","Callan","Dallas","Harvey","Muhammad","Mark","Javier","Karter","Zayn","Crew",
        "Eric","Simon","Aziel","Cyrus","Gavin","Marcus","Ronan","Derek","Avery","Omar",
        "Lane","Warren","Lennox","Paul","Blake","Jeremy","Tristan","Lukas","Steven","Emerson",
        "Walter","Cade","Ellis","Otto","Phoenix","Colt","Atticus","Kaleb","Israel","Tobias",
        "Holden","Saint","Romeo","Kenneth","Jorge","Angelo","Remington","Paxton","Cody","Finley",
        "Kayson","Koa","Kash","Josue","Ares","Hendrix","Bryce","Maximiliano","Zyaire","Reid"
  ],
  Girl: [
         "Olivia","Emma","Amelia","Charlotte","Mia","Sophia","Isabella","Evelyn","Ava","Sofia",
         "Camila","Harper","Luna","Eleanor","Violet","Aurora","Elizabeth","Eliana","Hazel","Chloe",
         "Ellie","Nora","Gianna","Lily","Emily","Aria","Scarlett","Penelope","Zoe","Ella",
         "Avery","Abigail","Mila","Lucy","Isla","Ivy","Layla","Lainey","Nova","Grace",
         "Willow","Riley","Emilia","Naomi","Elena","Madison","Valentina","Victoria","Stella","Delilah",
         "Maya","Hannah","Leah","Lillian","Genesis","Josephine","Sadie","Adeline","Zoey","Sophie",
         "Paisley","Alice","Ruby","Eloise","Madelyn","Leilani","Claire","Addison","Ayla","Emery",
         "Iris","Eden","Natalie","Maria","Maeve","Daisy","Vivian","Clara","Autumn","Liliana",
         "Everly","Audrey","Lyla","Jade","Kinsley","Millie","Madeline","Josie","Kennedy","Athena",
         "Melody","Caroline","Aaliyah","Anna","Sarah","Quinn","Lydia","Lucia","Allison","Hailey",
         "Ailany","Cora","Ariana","Parker","Natalia","Gabriella","Savannah","Brooklyn","Bella","Georgia",
         "Juniper","Alaia","Raelynn","Hadley","Rose","Julia","Serenity","Eliza","Margaret","Eva",
         "Amara","Melanie","Cecilia","Ashley","Rylee","Margot","Samantha","Catalina","Juliette","Aubrey",
         "Esther","Mary","Nevaeh","Skylar","Alina","Amira","Ember","Magnolia","Sienna","Charlie",
         "Elliana","Summer","Alana","Brielle","Remi","Sage","Valerie","Hallie","Wrenley","Kehlani",
         "Emerson","June","Sloane","Emersyn","Elsie","Oaklynn","Oakley","Blakely","Freya","Piper",
         "Valeria","Arya","Adalynn","Everleigh","Genevieve","Anastasia","Isabel","Peyton","Amaya","Isabelle",
         "Olive","Ruth","Ximena","Evangeline","Katherine","Callie","Rosalie","Alani","Lilah","Kaia",
         "Brianna","Bailey","Phoebe","Vivienne","Andrea","Myla","Lia","Sara","Kylie","Reese",
         "Annie","Daphne","Ada","Adaline","Arianna","Ariella","Sutton","Celeste","Jasmine","Mackenzie",
         "Haven","Scottie","Gemma","Ana","Tatum","Arabella","Lila","Molly","Stevie","Blake",
         "Aitana","Alaina","Wren","River","Noelle","Delaney","Journee","Blair","Adalyn","Kaylee",
         "Alexandra","Mabel","Norah","Presley","Alora","Vera","Celine","Amy","Brynlee","Nyla",
         "Saylor","Khloe","Antonella","Zara","Aliyah","Cataleya","Lennon","Kiara","Camille","Dahlia",
         "Kaylani","Mariana","Diana","Reagan","Selena","Kimberly","Rachel","Gracie","Faith","Juliana",
         "Miriam","Elise","Noa","Elaina","Maisie","Lilith","Collins","Palmer","Lilly","Shiloh",
         "Ophelia","Elianna","Lena","Harmony","Aspen","Rowan","Gia","Leila","Jane","Talia",
         "Adelaide","Dakota","Lola","Lucille","Kailani","Morgan","Zuri","Milani","Daniela","Selah",
         "Alessia","Angela","Juliet","Evie","Amora","Rory","Marley","Sydney","Alanna","Leia",
         "Luciana","Kamila","Harlow","Kali","Octavia","Amari","Sawyer","Gabriela","Ariel","Maggie"
  ],
};

function hashString(s){
  let h = 0;
  for(let i=0;i<s.length;i++){ h = (Math.imul(31,h) + s.charCodeAt(i)) | 0; }
  return h;
}

function mulberry32(seed){
  return function(){
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Same shape as the client's todayKey() — deliberately uses the function's local clock/timezone
// (whatever `timeZone` is set to on the schedule below), matching how the client uses the
// viewer's own local date. As long as this runs once during "today" in that timezone, the day
// key will match what users see in the app around the same time.
function todayKey(d){
  return `${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`;
}

// Exact port of nameOfTheDay() from the app, just with `state.info.gender` / `state.names`
// passed in as plain arguments instead of read off a global `state` object.
function computeNameOfDay(knownGenderRaw, existingNames, now){
  const today = todayKey(now);
  const startOfYear = new Date(now.getFullYear(), 0, 0);
  const dayOfYear = Math.floor((now - startOfYear) / (24*60*60*1000));
  const knownGender = (knownGenderRaw === 'Boy' || knownGenderRaw === 'Girl') ? knownGenderRaw : null;
  const gender = knownGender || (dayOfYear % 2 === 0 ? 'Girl' : 'Boy');
  const usedLower = new Set((existingNames || []).map(n => (n.name || '').trim().toLowerCase()));
  const pool = NAME_SUGGESTIONS[gender].filter(n => !usedLower.has(n.toLowerCase()));
  if(pool.length === 0) return { gender, name: null };
  const rand = mulberry32(hashString(today + gender));
  const idx = Math.floor(rand() * pool.length);
  return { gender, name: pool[idx] };
}

// EDIT ME: when this runs each day, and in what timezone. "0 8 * * *" = 8:00 AM every day.
// The timeZone matters for which calendar day today's suggestion lands on — set it to wherever
// you actually live.
const SCHEDULE = "0 8 * * *";
const TIMEZONE = "America/New_York";

exports.dailyNameOfDayPush = onSchedule({ schedule: SCHEDULE, timeZone: TIMEZONE }, async () => {
  const now = new Date();
  const householdsSnap = await db.ref("households").once("value");
  const households = householdsSnap.val() || {};

  const results = [];
  for(const code of Object.keys(households)){
    const household = households[code] || {};
    const pushTokens = household.pushTokens || {};
    const tokens = Object.keys(pushTokens);
    if(tokens.length === 0) continue; // nobody in this household has notifications on
    if(!sideShown(household.info, "pre")) continue; // Baby only

    const gender = household.info && household.info.gender;
    const names = household.names || [];
    const { gender: pickedGender, name } = computeNameOfDay(gender, names, now);
    if(!name){
      logger.info(`[${code}] no suggestions left for ${pickedGender}, skipping push`);
      continue;
    }

    const { sent, failed } = await sendPushToTokens(code, pushTokens, {
      title: "Baby name of the day",
      body: `Today's ${pickedGender.toLowerCase()} name is ${name}`,
    }, { url: "./index.html" }, null, "dailyName");
    results.push({ code, name: pickedGender, sent, failed });
  }

  logger.info("dailyNameOfDayPush finished", results);
});

// ---------------------------------------------------------------------------------------------
// Additional push notifications: (1) a weekly nudge when a household enters a new pregnancy
// week, (2) a heads-up when a partner adds a new shared note, (3) a heads-up when a partner
// creates a new checklist, (4) a heads-up when a partner adds a new baby name idea.
// ---------------------------------------------------------------------------------------------

// Exact port of weeksFromDueDate() from the app (server-side version just takes `now` as an
// argument instead of calling `new Date()` internally, so it's easy to test).
function weeksFromDueDate(dueDateStr, now){
  const due = new Date(dueDateStr + "T00:00:00");
  const totalDays = 280; // 40 weeks
  const conception = new Date(due.getTime() - totalDays*24*60*60*1000);
  const elapsedMs = now - conception;
  let week = Math.floor(elapsedMs / (7*24*60*60*1000));
  if(week < 4) week = 4;
  if(week > 40) week = 40;
  return week;
}

// Firebase can return a sparse/edited array back from .val() as a plain object (keyed "0","1",...)
// instead of a real array, depending on what's stored. Normalize either shape to a real array.
function toArray(val){
  if(Array.isArray(val)) return val;
  if(val && typeof val === "object") return Object.values(val);
  return [];
}

// Whether the household shows this side of the app ("pre" is Pregnancy, "post" is Baby). Same rule
// as sidesShown() in the app: unset means Pregnancy only.
function sideShown(info, side){
  const v = info && info.sides && info.sides.show;
  const show = v === "post" || v === "both" ? v : "pre";
  return show === "both" || show === side;
}

// What the newer alerts are set to on a device that has never been asked about them. Same as the
// `byDefault` values of NOTIF_TYPES in the app.
const NEWER_DEFAULTS = { familyAdded: true, feedDue: true, careFeed: false, careSleep: false, careDiaper: false, careHealth: false, careMilestone: true, babyNote: false };

// Whether a given token record has a given notification category turned on. A token written
// before per-category prefs existed has no `prefs` field at all — treat that as "everything on"
// for the Pregnancy categories, matching what the single old all-or-nothing toggle used to mean,
// so upgrading the app doesn't silently cut off notifications someone already opted into. A token
// that HAS a `prefs` object just doesn't have `true` recorded for a Pregnancy category the user
// never turned on. The categories in NEWER_DEFAULTS came later, so one that isn't
// recorded uses its default.
function categoryEnabled(info, key){
  if(!info) return false;
  const saved = info.prefs ? info.prefs[key] : undefined;
  if(saved === undefined || saved === null) return key in NEWER_DEFAULTS ? NEWER_DEFAULTS[key] : !info.prefs;
  return !!saved;
}

// The two parts of a household that decide who hears about something.
async function alertSettings(code){
  const [info, pushTokens] = await Promise.all(["info", "pushTokens"].map(async part =>
    (await db.ref(`households/${code}/${part}`).once("value")).val() || {}));
  return { info, pushTokens };
}

// Shared helper: send one push to every token in `pushTokens` EXCEPT ones belonging to
// `excludeUser` (pass null/undefined to send to everyone) AND only to tokens that have
// `categoryKey` turned on (a list means any one of them is enough; pass null/undefined to skip
// that filter), then clean up any tokens
// Firebase reports as dead. Mirrors the send+cleanup logic in dailyNameOfDayPush above.
async function sendPushToTokens(code, pushTokens, notification, data, excludeUser, categoryKey){
  const entries = Object.entries(pushTokens || {});
  const targets = entries.filter(([, info]) => {
    if(excludeUser && info && info.user === excludeUser) return false;
    if(categoryKey && ![].concat(categoryKey).some(key => categoryEnabled(info, key))) return false;
    return true;
  });
  const tokens = targets.map(([token]) => token);
  if(tokens.length === 0) return { sent: 0, failed: 0 };

  // Deliberately a DATA-ONLY message — no top-level `notification` field. When a push has BOTH
  // `notification` and `data`, FCM's web SDK auto-displays a system notification from the
  // `notification` field while the app is backgrounded/closed, AND our own onBackgroundMessage
  // handler in firebase-messaging-sw.js separately calls showNotification() for the same push —
  // so every notification showed up twice. Folding title/body into `data` (plain strings, which
  // is all a data payload supports) makes displaying it entirely our own code's job, done in
  // exactly one place, whether the app is foregrounded (onMessage) or not (onBackgroundMessage).
  const message = {
    data: { ...(data || {}), title: notification.title || "Crib", body: notification.body || "" },
    tokens,
  };
  const response = await admin.messaging().sendEachForMulticast(message);

  const deadTokenUpdates = {};
  response.responses.forEach((r, i) => {
    if(!r.success){
      const errCode = r.error && r.error.code;
      if(errCode === "messaging/registration-token-not-registered" || errCode === "messaging/invalid-registration-token"){
        deadTokenUpdates[`households/${code}/pushTokens/${tokens[i]}`] = null;
      }
    }
  });
  if(Object.keys(deadTokenUpdates).length){
    await db.ref().update(deadTokenUpdates);
  }
  return { sent: response.successCount, failed: response.failureCount };
}

// ---- 1. Weekly "new pregnancy week" push ----
// Runs daily (like dailyNameOfDayPush) but only actually sends a notification the first time it
// notices a household's computed week number has changed since the last time it checked — so in
// practice each household hears from this about once a week, on whatever day their pregnancy
// week actually rolls over. The current week number is stored at households/{code}/notifyState
// /lastWeekNotified purely for this bookkeeping; it's never read by the app itself.
const WEEKLY_SCHEDULE = "5 8 * * *";

exports.weeklyUpdatePush = onSchedule({ schedule: WEEKLY_SCHEDULE, timeZone: TIMEZONE }, async () => {
  const now = new Date();
  const householdsSnap = await db.ref("households").once("value");
  const households = householdsSnap.val() || {};

  const results = [];
  for(const code of Object.keys(households)){
    const household = households[code] || {};
    const pushTokens = household.pushTokens || {};
    if(Object.keys(pushTokens).length === 0) continue;

    const dueDate = household.info && household.info.dueDate;
    if(!dueDate) continue;

    const week = weeksFromDueDate(dueDate, now);
    const lastWeekNotified = household.notifyState && household.notifyState.lastWeekNotified;

    if(lastWeekNotified === undefined || lastWeekNotified === null){
      // First time we've ever checked this household (feature just shipped, or brand new
      // household). Record a baseline without sending, so turning this on doesn't immediately
      // blast an unexpected "new week" push mid-week to everyone who already has the app.
      await db.ref(`households/${code}/notifyState/lastWeekNotified`).set(week);
      continue;
    }
    if(lastWeekNotified === week) continue; // still the same pregnancy week — nothing to announce
    if(!sideShown(household.info, "pre")){
      // Baby only. Keep count anyway, so switching Pregnancy back on doesn't announce an old week.
      await db.ref(`households/${code}/notifyState/lastWeekNotified`).set(week);
      continue;
    }

    const { sent, failed } = await sendPushToTokens(code, pushTokens, {
      title: `Week ${week} has arrived!`,
      body: "Check out this week's new baby facts and checklist items!",
    }, { url: "./index.html" }, null, "weeklyUpdate");

    await db.ref(`households/${code}/notifyState/lastWeekNotified`).set(week);
    results.push({ code, week, sent, failed });
  }

  logger.info("weeklyUpdatePush finished", results);
  await forgetOldAlerts(now.getTime());
});

// ---- 2. "Partner added a note" push ----
// Fires on every write to a household's noteThemes array (adds, edits, deletes, renames — it's
// all one array written as a whole, per saveHousehold('noteThemes') on the client) and diffs
// note IDs before vs. after to find ones that are genuinely new. Skips the household's very first
// noteThemes write (before.exists() === false) so the one-time Journal->Notes migration or a
// brand-new household populating its first theme doesn't fire a flood of "new note" pushes for
// notes that already existed. Notes marked private are never announced. A note belongs to the
// Pregnancy side, the Baby side or both (`side`, unset means Pregnancy), and each side has its own
// switch; a note on both goes to anyone with either one on.
exports.newNotePush = onValueWritten("households/{code}/noteThemes", async (event) => {
  const code = event.params.code;
  if(!event.data.before.exists()) return;

  const beforeThemes = toArray(event.data.before.val());
  const afterThemes = toArray(event.data.after.val());

  const beforeIds = new Set();
  beforeThemes.forEach(theme => toArray(theme && theme.notes).forEach(n => { if(n) beforeIds.add(n.id); }));

  const newNotes = [];
  afterThemes.forEach(theme => {
    toArray(theme && theme.notes).forEach(n => {
      if(n && !beforeIds.has(n.id) && n.visibility === "public") newNotes.push({ note: n, themeName: (theme && theme.name) || "Notes" });
    });
  });
  if(newNotes.length === 0) return;

  const { info, pushTokens } = await alertSettings(code);
  if(Object.keys(pushTokens).length === 0) return;

  for(const { note, themeName } of newNotes){
    const on = note.side === "both" ? ["pre", "post"] : [note.side === "post" ? "post" : "pre"];
    const categories = on.filter(side => sideShown(info, side)).map(side => side === "post" ? "babyNote" : "newNote");
    if(categories.length === 0) continue;
    const preview = (note.text || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
    await sendPushToTokens(code, pushTokens, {
      title: `${note.authorName || "Your partner"} added a note`,
      body: preview ? `${themeName}: ${preview}` : `New note in ${themeName}`,
    }, { url: "./index.html" }, note.authorName, categories);
  }
});

// ---- 3. "Partner created a checklist" push ----
// Same before/after diff approach as newNotePush, but on the checklists array. Only checklists
// carrying a `createdBy` field trigger a push — older checklists created before this field existed
// won't, and neither will the pre-existing one-time single-checklist migration on the client.
exports.newChecklistPush = onValueWritten("households/{code}/checklists", async (event) => {
  const code = event.params.code;
  if(!event.data.before.exists()) return;

  const before = toArray(event.data.before.val());
  const after = toArray(event.data.after.val());
  const beforeIds = new Set(before.map(c => c && c.id));
  const newChecklists = after.filter(c => c && !beforeIds.has(c.id) && c.createdBy);
  if(newChecklists.length === 0) return;

  const { info, pushTokens } = await alertSettings(code);
  if(Object.keys(pushTokens).length === 0 || !sideShown(info, "pre")) return;

  for(const cl of newChecklists){
    await sendPushToTokens(code, pushTokens, {
      title: `${cl.createdBy} added a checklist`,
      body: `New checklist: "${cl.name}"`,
    }, { url: "./index.html" }, cl.createdBy, "newChecklist");
  }
});

// ---- 4. "Partner added a name" push ----
// Same before/after diff approach as newNotePush/newChecklistPush, but on the shared names list.
// Every name already carries an `addedBy` field (who added it), so no client-side field addition
// was needed for this one, unlike newChecklistPush's `createdBy`. Only names landing straight in
// Favorites (list === 'favorite') should trigger a push — names added straight to the Skipped
// list (list === 'skipped', via the "Skip name" flow) are intentionally not favorites and
// shouldn't notify the other parent.
exports.newNamePush = onValueWritten("households/{code}/names", async (event) => {
  const code = event.params.code;
  if(!event.data.before.exists()) return;

  const before = toArray(event.data.before.val());
  const after = toArray(event.data.after.val());
  const beforeIds = new Set(before.map(n => n && n.id));
  const newNames = after.filter(n => n && !beforeIds.has(n.id) && n.addedBy && n.list === 'favorite');
  if(newNames.length === 0) return;

  const { info, pushTokens } = await alertSettings(code);
  if(Object.keys(pushTokens).length === 0 || !sideShown(info, "pre")) return;

  for(const n of newNames){
    await sendPushToTokens(code, pushTokens, {
      title: `${n.addedBy} added a name`,
      body: `New name idea: "${n.name}"`,
    }, { url: "./index.html" }, n.addedBy, "newName");
  }
});

// ---------------------------------------------------------------------------------------------
// Baby side. Entries are one record each at households/{code}/care/log/{id}. What a family member
// logs lands in the family copy first, at family/{familyId}/care/{type}/{id}, and only reaches the
// household once a parent opens the app, so both places are watched and each entry is announced once.
// ---------------------------------------------------------------------------------------------

// Same labels as DIAPER_KINDS, HEALTH_KINDS and MILESTONES in the app.
const DIAPER_KINDS = { wet: "Wet", dirty: "Dirty", both: "Wet and dirty" };
const HEALTH_KINDS = { temperature: "Temperature", medicine: "Medicine", growth: "Weight or length", visit: "Doctor visit", vaccine: "Vaccine", symptom: "Symptom", other: "Other" };
const MILESTONES = {
  smile: "First smile", laugh: "First laugh", head: "Held head up", roll: "Rolled over", sit: "Sat up",
  crawl: "Crawling", stand: "Standing", walk: "Walking", word: "First word", talk: "Talking",
  tooth: "First tooth", solids: "First solid food", night: "Slept through the night",
};
const MIN_MS = 60 * 1000, HOUR_MS = 60 * MIN_MS, DAY_MS = 24 * HOUR_MS;

function label(labels, key, otherwise){ return Object.prototype.hasOwnProperty.call(labels, key) ? labels[key] : otherwise; }
function shortText(v){ return String(v === undefined || v === null ? "" : v).replace(/\s+/g, " ").trim().slice(0, 100); }
function duration(ms){
  const min = Math.max(1, Math.round(ms / MIN_MS)), h = Math.floor(min / 60);
  return h ? (min % 60 ? `${h}h ${min % 60}m` : `${h}h`) : `${min}m`;
}

// What to say about each kind of entry. The entry's own note is left out, since alerts show on
// lock screens.
const CARE_ALERTS = {
  feed: { category: "careFeed", title: "logged a feeding", body: e => {
    const length = e.end > e.start ? duration(e.end - e.start) : "";
    if(e.method === "nursing") return "Nursing" + (length ? `: ${length}` : "");
    if(e.method === "solids") return "Solids" + (e.food ? `: ${shortText(e.food)}` : "");
    return "Bottle" + (Number(e.amount) > 0 ? `: ${Number(e.amount)} ${e.unit === "ml" ? "ml" : "oz"}` : "");
  } },
  sleep: { category: "careSleep", title: "logged a sleep", body: e => `Slept ${duration(e.end - e.start)}` },
  diaper: { category: "careDiaper", title: "logged a diaper", body: e => label(DIAPER_KINDS, e.kind, "Diaper") },
  health: { category: "careHealth", title: "logged a health event", body: e => {
    const value = shortText(e.value);
    if(e.kind === "temperature") return `Temperature: ${value}°${e.unit === "C" ? "C" : "F"}`;
    return label(HEALTH_KINDS, e.kind, "Other") + (value ? `: ${value}` : "");
  } },
  milestone: { category: "careMilestone", title: "logged a milestone", body: e => label(MILESTONES, e.kind, shortText(e.value) || "New milestone") },
};

// A sleep or a timed feed isn't announced until it's over.
function finished(e){ return !!(e && !e.running && (e.type !== "sleep" || e.end)); }

// Whether this write is the moment to announce: when an entry first appears, or if it was
// started with the timer, when that stops. Later edits stay quiet.
function isNewlyLogged(type, before, after){
  if(!after || after.deleted || !after.start) return false;
  return finished({ ...after, type }) && !(before && finished({ ...before, type }));
}

// True for the first caller only. Covers an entry being seen in both places, and Firebase
// occasionally delivering the same event twice. Kept outside households/ and family/, where the
// database rules let no app read or write.
async function claimAlert(code, id, now){
  const result = await db.ref(`alertsSent/${code}/${id}`).transaction(was => was ? undefined : now);
  return result.committed;
}
async function forgetOldAlerts(now){
  const all = (await db.ref("alertsSent").once("value")).val() || {}, old = {};
  Object.keys(all).forEach(code => Object.keys(all[code]).forEach(id => { if(now - all[code][id] > 90 * DAY_MS) old[`alertsSent/${code}/${id}`] = null; }));
  if(Object.keys(old).length) await db.ref().update(old);
}

async function announceCare(code, id, entry){
  const alert = CARE_ALERTS[entry.type];
  const { info, pushTokens } = await alertSettings(code);
  if(!(await claimAlert(code, id, Date.now()))) return;
  if(!sideShown(info, "post")) return;
  const who = entry.updatedBy || entry.by;
  await sendPushToTokens(code, pushTokens, {
    title: `${shortText(who) || "Someone"} ${alert.title}`,
    body: alert.body(entry),
  }, { url: "./index.html" }, who, alert.category);
}

// ---- 5. "Someone logged a feeding, sleep, diaper, health event or milestone" push ----
exports.careLogPush = onValueWritten("households/{code}/care/log/{id}", async (event) => {
  const { code, id } = event.params, before = event.data.before.val(), after = event.data.after.val();
  const type = (after || before).type;
  if(type === "feed") await trackFeed(code, id, after);
  if(!Object.prototype.hasOwnProperty.call(CARE_ALERTS, type) || !isNewlyLogged(type, before, after)) return;
  await announceCare(code, id, after);
});

exports.familyCareLogPush = onValueWritten("family/{fid}/care/{type}/{id}", async (event) => {
  const { fid, type, id } = event.params, before = event.data.before.val(), after = event.data.after.val();
  if(!after) return;                 // removed here after being dealt with in the household
  if(!before && after.h) return;     // `h` marks a copy of something the household already has
  if(!Object.prototype.hasOwnProperty.call(CARE_ALERTS, type)) return;
  const announce = isNewlyLogged(type, before, after);
  if(type !== "feed" && !announce) return;
  const code = (await db.ref(`family/${fid}/code`).once("value")).val();
  if(!code) return;
  if(type === "feed") await trackFeed(code, id, after);
  if(announce) await announceCare(code, id, { ...after, type });
});

// ---- 6. "Partner added a family member" push ----
// Only parents have notifications, so this only ever reaches the other parent.
exports.familyAddedPush = onValueWritten("family/{fid}/members/{mid}", async (event) => {
  const { fid, mid } = event.params, member = event.data.after.val();
  if(event.data.before.exists() || !member || !member.name) return;
  const code = (await db.ref(`family/${fid}/code`).once("value")).val();
  if(!code) return;
  const { pushTokens } = await alertSettings(code);
  if(!(await claimAlert(code, `member-${mid}`, Date.now()))) return;
  await sendPushToTokens(code, pushTokens, {
    title: `${shortText(member.by) || "Your partner"} added a family member`,
    body: shortText(member.name) + (member.rel ? `, ${shortText(member.rel)}` : ""),
  }, { url: "./index.html" }, member.by, "familyAdded");
});

// ---- 7. "Time for a feeding" push ----
// The next feeding is due a set number of hours after the last one started, the same as "Next
// around" in the app. feedDue/{code} holds the latest feed for each household that has a feeding
// schedule, so checking every few minutes doesn't mean reading every household.
async function feedSchedule(code){ return Number((await db.ref(`households/${code}/care/settings/feedEveryHours`).once("value")).val()) || 0; }

async function trackFeed(code, id, entry){
  const every = await feedSchedule(code), ref = db.ref(`feedDue/${code}`);
  if(!every) return ref.remove();
  const last = (await ref.once("value")).val();
  if(!last || (last.id === id && (!entry || entry.deleted || entry.start !== last.start))) return findLastFeed(code, every);
  if(!entry || entry.deleted || !(entry.start > last.start)) return;
  await ref.transaction(now => now && now.start >= entry.start ? undefined : { id, start: entry.start, every });
}

// Starts over from the full log: when a schedule is set, or the latest feed is edited or deleted.
async function findLastFeed(code, every){
  const [log, fid] = await Promise.all(["care/log", "family/id"].map(async path => (await db.ref(`households/${code}/${path}`).once("value")).val()));
  const theirs = fid ? (await db.ref(`family/${fid}/care/feed`).once("value")).val() : null;
  const feeds = {};
  Object.entries(log || {}).forEach(([id, e]) => { if(e && e.type === "feed" && e.start) feeds[id] = e; });
  Object.entries(theirs || {}).forEach(([id, e]) => {
    if(!e || !e.start) return;
    if(e.deleted){ delete feeds[id]; return; }
    if(feeds[id] ? (e.updatedAt || 0) > (feeds[id].updatedAt || 0) : !e.h) feeds[id] = e;
  });
  const last = Object.entries(feeds).sort((a, b) => b[1].start - a[1].start)[0];
  await db.ref(`feedDue/${code}`).set(last ? { id: last[0], start: last[1].start, every } : null);
}

exports.feedScheduleChanged = onValueWritten("households/{code}/care/settings/feedEveryHours", async (event) => {
  const every = Number(event.data.after.val()) || 0;
  if(!every) return db.ref(`feedDue/${event.params.code}`).remove();
  await findLastFeed(event.params.code, every);
});

// Goes to everyone in the household, whoever logged the last feed. Once per feed, and not at all if
// it's already well overdue, e.g. when an old feed is logged late or a schedule has just been set.
const FEED_ALERT_WINDOW = 30 * MIN_MS;

async function sendDueFeeds(now){
  const all = (await db.ref("feedDue").once("value")).val() || {};
  await Promise.all(Object.entries(all).map(async ([code, feed]) => {
    const due = feed.start + feed.every * HOUR_MS;
    if(feed.alerted === due || now < due || now - due > FEED_ALERT_WINDOW) return;
    try{
      const { info, pushTokens } = await alertSettings(code);
      if(!sideShown(info, "post")) return;
      await db.ref(`feedDue/${code}/alerted`).set(due);
      await sendPushToTokens(code, pushTokens, {
        title: "Time for a feeding",
        body: `It's been ${duration(feed.every * HOUR_MS)} since the last one`,
      }, { url: "./index.html" }, null, "feedDue");
    }catch(e){ logger.error(`[${code}] feeding alert failed`, e); }
  }));
}
exports.feedDuePush = onSchedule({ schedule: "*/5 * * * *", timeZone: TIMEZONE }, () => sendDueFeeds(Date.now()));
