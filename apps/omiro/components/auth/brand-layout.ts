// The launch overlay and the native splash draw the same mascot at the same size, so the hand-off
// from one to the other is invisible. expo-splash-screen's `imageWidth` must equal
// LAUNCH_MASCOT_WIDTH; tests/app-config-identity.test.ts holds the two together.

const MASCOT_ASPECT = 1295 / 1214; // omiro-auth-mascot.png, height over width

export const MASCOT_WIDTH = 112;
export const MASCOT_HEIGHT = MASCOT_WIDTH * MASCOT_ASPECT;

export const LAUNCH_MASCOT_WIDTH = 150;
export const LAUNCH_SCALE = LAUNCH_MASCOT_WIDTH / MASCOT_WIDTH;
