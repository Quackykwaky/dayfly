/**
 * Every UI string in Dayfly. Voice: short, warm, dry, second person.
 * No guilt, no streaks, no exclamation marks, no em dashes (tests check the last two).
 * Contextual nudges live in nudges.ts.
 */
import type { CameraErrorCode, NetErrorCode } from '../contracts';

const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

export interface Message { title: string; body: string; action: string }

const cameraErrors: Record<CameraErrorCode, Message> = {
  denied: {
    title: 'The camera is switched off for Dayfly',
    body: 'Allow camera and microphone in your browser or phone settings, then come back.',
    action: 'Try again',
  },
  missing: {
    title: 'No camera here',
    body: 'This device does not seem to have one. You can still try a simulated day.',
    action: 'Try again',
  },
  busy: {
    title: 'Something else has the camera',
    body: 'Close the other app or tab that is using it.',
    action: 'Try again',
  },
  insecure: {
    title: 'The camera needs a secure address',
    body: 'Open Dayfly with https, or on this computer with localhost.',
    action: 'Try again',
  },
  unknown: {
    title: 'The camera did not start',
    body: 'We are not sure why. A second try often does it.',
    action: 'Try again',
  },
};

const netErrors: Record<NetErrorCode, Message> = {
  offline: {
    title: 'You are offline',
    body: 'Swarms need a connection. Your own day does not.',
    action: 'Try again',
  },
  not_found: {
    title: 'No swarm with that code',
    body: 'Check the five characters with whoever sent it.',
    action: 'Edit code',
  },
  full: {
    title: 'This swarm is full',
    body: 'Eight is the most it can hold.',
    action: 'OK',
  },
  ended: {
    title: 'This swarm has ended',
    body: 'No more clips can be added.',
    action: 'OK',
  },
  over_budget: {
    title: 'That clip is longer than what you have left',
    body: 'Your share of this swarm is nearly used. Try a shorter one.',
    action: 'OK',
  },
  unauthorized: {
    title: 'We lost track of who you are',
    body: 'Join again with the same code.',
    action: 'Join again',
  },
  bad_request: {
    title: 'That did not go through',
    body: 'Something about it was not right. Try once more.',
    action: 'Try again',
  },
  server: {
    title: 'The swarm server is having a moment',
    body: 'Give it a few seconds.',
    action: 'Try again',
  },
};

export const copy = {
  brand: {
    name: 'Dayfly',
    tagline: 'Days fly. Keep thirty seconds.',
    promise: 'A day has 86,400 seconds. Keep thirty. The rest are for living.',
  },

  common: {
    next: 'Next', back: 'Back', close: 'Close', cancel: 'Cancel', done: 'Done', ok: 'OK',
    save: 'Save', share: 'Share', tryAgain: 'Try again', notNow: 'Not now', skip: 'Skip', loading: 'One moment',
  },

  onboarding: {
    screens: [
      { id: 'days-fly', title: 'Days fly.', body: 'Dayfly keeps thirty seconds of each one. The other 86,370 are for living.' },
      { id: 'small-moments', title: 'Catch it, then look up.', body: 'Clips run one to five seconds. Each one you keep colours the ring with its hour.' },
      { id: 'one-film', title: 'Tonight, one film.', body: 'Your clips, in order, uncut and unfiltered. Watch it, save it, send it to a friend.' },
    ] as const,
    nameLabel: 'What do friends call you?',
    namePlaceholder: 'Your name',
    nameHint: 'Only shown in a swarm.',
    start: 'Start my day',
  },

  permission: {
    title: 'Dayfly needs your camera and microphone',
    body: 'They are on only while the camera is open. Your day stays on this device until you share it.',
    allow: 'Allow camera',
    simulate: 'Try a simulated day',
  },

  camera: {
    shutterLabel: (remainingSec: number) => `Record a clip. ${plural(remainingSec, 'second')} left today`,
    stopLabel: 'Stop recording',
    flip: 'Flip camera',
    openTimeline: 'Your day so far',
    openSwarm: 'Swarm',
    left: (sec: number) => `${sec} s left`,
    used: (used: number, total: number) => `${used} of ${total} seconds used`,
    tapToStop: 'Tap to stop',
    cancelCountdown: 'Tap to cancel',
    full: 'Your day is full',
    fullBody: 'Nothing left to film. Everything left to do.',
    tooShort: 'That was under a second. Give it a little longer.',
    simBadge: 'Simulated camera',
  },

  preview: {
    title: 'Keep this one?',
    keep: 'Keep',
    retake: 'Retake',
    cost: (sec: number) => `Uses ${plural(sec, 'second')}`,
    retakeFree: 'Retakes are free.',
    keepNote: 'Kept clips stay kept for the day.',
    firstKeepTitle: 'Keeping is for the whole day',
    firstKeepBody: 'You cannot delete a kept clip during the day. You can leave it out of the film tonight.',
    discardTitle: 'Leave without keeping it?',
    discardConfirm: 'Discard clip',
    discardStay: 'Go back',
    saveFailedTitle: 'That clip could not be saved',
    saveFailedBody: 'Your device may be out of space. Nothing was charged.',
  },

  timeline: {
    title: 'Today',
    pastTitle: 'Past days',
    remaining: (sec: number) => (sec > 0 ? `${plural(sec, 'second')} still to spend, or not` : 'All spent'),
    emptyTitle: 'Nothing yet, and that is fine',
    emptyBody: 'Your clips will gather here, with all the living in between.',
    emptyAction: 'Open camera',
    now: 'Now',
    locked: 'Kept. You can leave it out tonight.',
    play: 'Play clip',
  },

  past: {
    emptyTitle: 'No films yet',
    emptyBody: 'Your first one arrives tonight.',
    quietDay: 'A day kept entirely to yourself.',
    today: 'Today',
    yesterday: 'Yesterday',
  },

  review: {
    readyTitle: 'Your day is ready',
    readyBody: 'Have a look before it becomes a film.',
    readyAction: 'Review my day',
    later: 'Later tonight',
    title: 'Last look',
    body: 'Leave out anything that was an accident. The seconds do not come back.',
    leaveOut: 'Leave out',
    putBack: 'Put back',
    leftOut: 'Left out',
    summary: (moments: number, sec: number) => `${plural(moments, 'moment')}, ${plural(sec, 'second')}`,
    make: 'Make my film',
    backToDay: 'Keep filming',
    confirmTitle: 'Close the day?',
    confirmBody: 'Once the film is made, today is finished. No more clips, no changes.',
    confirmAction: 'Make the film',
    confirmCancel: 'Not yet',
    allRemovedTitle: 'Everything is left out',
    allRemovedBody: 'Put one clip back to make a film, or let today stay yours alone.',
    emptyTitle: 'Nothing to put in a film',
    emptyBody: 'You were busy. That counts.',
    autoSealed: 'Your last day closed itself at four in the morning.',
  },

  film: {
    makingTitle: 'Making your film',
    makingBody: 'Putting the day in order.',
    makingHint: 'Keep Dayfly open for a moment.',
    progress: (p: number) => `${Math.round(Math.min(1, Math.max(0, p)) * 100)}%`,
    readyTitle: 'There it is',
    readyBody: 'That was today.',
    play: 'Play',
    replay: 'Watch again',
    share: 'Share',
    download: 'Save video',
    saved: 'Saved to your downloads',
    shareUnavailable: 'Sharing is not available here. Save the video instead.',
    shareText: 'My day, in seconds. Made with Dayfly.',
    formatLabel: 'Shape',
    formats: { '9:16': 'Tall', '1:1': 'Square', '16:9': 'Wide' } as const,
    formatHints: { '9:16': 'Stories, Reels, TikTok', '1:1': 'Feeds', '16:9': 'YouTube, TV' } as const,
    skipped: (n: number) => `${plural(n, 'clip')} could not be read and ${n === 1 ? 'was' : 'were'} left out.`,
    failedTitle: 'The film did not come together',
    failedBody: 'Your clips are safe. Try making it again.',
    failedAction: 'Try again',
  },

  swarm: {
    title: 'Swarm',
    intro: 'One hangout, one film, made by everyone there.',
    introBody: 'Up to eight people. Fifteen seconds each. It has its own seconds, so your day is not touched.',
    privacy: 'Swarm clips go to the swarm server and can be seen by everyone who joins.',
    create: 'Start a swarm',
    join: 'Join with a code',
    nameLabel: 'Your name in this swarm',
    createTitle: 'What is the occasion?',
    titleLabel: 'Name it',
    titlePlaceholder: 'Rooftop dinner',
    createAction: 'Start',
    joinTitle: 'Enter the code',
    codeLabel: 'Five character code',
    codePlaceholder: 'ABCDE',
    joinAction: 'Join',
    lobbyWaiting: 'Waiting for the others',
    lobbyWaitingBody: 'Share the code, or let them scan it.',
    shareCode: 'Share invite',
    copyLink: 'Copy link',
    linkCopied: 'Link copied',
    inviteText: (title: string, code: string) => `Join "${title}" on Dayfly. The code is ${code}.`,
    people: (n: number) => plural(n, 'person', 'people'),
    clips: (n: number) => plural(n, 'clip'),
    yourShare: (sec: number) => (sec > 0 ? `${plural(sec, 'second')} of yours left` : 'Your share is in'),
    you: 'You',
    host: 'Host',
    noClipsTitle: 'No clips yet',
    noClipsBody: 'Someone has to go first.',
    record: 'Add a clip',
    sending: 'Sending',
    sent: 'In the swarm',
    sendFailed: 'Not sent yet. We will hold on to it.',
    retrySend: 'Send again',
    reconnecting: 'Reconnecting',
    live: 'Live',
    demoFriends: 'Add simulated friends',
    demoBadge: 'Simulated',
    end: 'End swarm',
    endTitle: 'End it for everyone?',
    endBody: 'No more clips can be added. Everyone gets the film.',
    endConfirm: 'End swarm',
    endCancel: 'Keep going',
    leave: 'Leave',
    leaveTitle: 'Leave this swarm?',
    leaveBody: 'You will need the code to get back in.',
    leaveConfirm: 'Leave',
    endedTitle: 'That was a good one',
    endedBody: (people: number, clips: number) => `${plural(people, 'person', 'people')}, ${plural(clips, 'clip')}, one film.`,
    endedEmpty: 'Nobody filmed a thing. Must have been good.',
    removeOwn: 'Remove my clip',
    makeFilm: 'Make the film',
  },

  settings: {
    title: 'Settings',
    name: 'Name',
    countdown: 'Countdown',
    countdownOptions: { 0: 'Off', 3: '3 seconds' } as const,
    budget: 'Seconds a day',
    budgetHint: 'Changes start tomorrow.',
    sealHour: 'Day is ready at',
    sealHourHint: 'When Dayfly offers to make the film. Days close at 04:00 either way.',
    timestamps: 'Times in the film',
    timestampsHint: 'A small clock on each clip.',
    nudges: 'Gentle notes',
    nudgesHint: 'A line now and then about your seconds.',
    haptics: 'Haptics',
    sounds: 'Sounds',
    swarmServer: 'Swarm server',
    swarmServerHint: 'Leave empty to use this one.',
    simulate: 'Simulated day',
    simulateHint: 'Sample clips and a clock you can move. For trying things out.',
    about: 'About Dayfly',
    aboutBody: 'Named after the dayfly, which gets one day and uses all of it.',
    privacy: 'Your days are stored on this device. Only swarm clips leave it.',
  },

  errors: {
    camera: cameraErrors,
    net: netErrors,
    storage: {
      title: 'Dayfly cannot save on this device',
      body: 'Free up some space, or leave private browsing.',
      action: 'Try again',
    } as Message,
    generic: { title: 'Something went wrong', body: 'Your kept clips are safe.', action: 'Try again' } as Message,
  },
} as const;

export type Copy = typeof copy;
