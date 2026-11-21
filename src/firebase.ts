import { initializeApp, type FirebaseApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, type GenerativeModel, type OnDeviceParams, type ModelParams } from 'firebase/ai';

const env = import.meta.env;

export const firebaseConfigured = Boolean(env.VITE_FIREBASE_API_KEY && env.VITE_FIREBASE_PROJECT_ID);

// Without a real config the on-device path may still work (it runs in Chrome),
// but cloud calls will fail. The UI shows a warning in that case.
const config = firebaseConfigured
  ? {
      apiKey: env.VITE_FIREBASE_API_KEY,
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: env.VITE_FIREBASE_PROJECT_ID,
      storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      appId: env.VITE_FIREBASE_APP_ID,
    }
  : { apiKey: 'not-configured', projectId: 'not-configured', appId: 'not-configured' };

export const app: FirebaseApp = initializeApp(config);

// App Check needs a browser (reCAPTCHA); skip it in unit tests running in Node.
if (firebaseConfigured && typeof window !== 'undefined') {
  if (env.DEV) {
    // Prints a debug token in the console. Register it in Firebase console >
    // App Check > Apps > Manage debug tokens. Never commit the token.
    (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN: boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  }
  initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(env.VITE_RECAPTCHA_ENTERPRISE_KEY ?? 'debug-only'),
    isTokenAutoRefreshEnabled: true,
  });
}

export const ai = getAI(app, { backend: new GoogleAIBackend() });

export type Where = 'device' | 'cloud';

// Default cloud model for hybrid in JS SDK v13 (docs: ai-logic/hybrid/web/configuration-options).
export const CLOUD_MODEL = 'gemini-3.5-flash-lite';

/**
 * Personal letter content uses ONLY_ON_DEVICE by default. Cloud is used only when
 * the user has said yes for this run. We never use PREFER_ON_DEVICE for letters,
 * because a silent fallback would send personal data to the cloud.
 */
export function letterModel(
  where: Where,
  onDevice: OnDeviceParams = {},
  inCloud: Partial<ModelParams> = {},
  withImage = false,
  signal?: AbortSignal,
): GenerativeModel {
  return getGenerativeModel(ai, {
    mode: where === 'device' ? InferenceMode.ONLY_ON_DEVICE : InferenceMode.ONLY_IN_CLOUD,
    onDeviceParams: {
      ...onDevice,
      createOptions: {
        // Only ask for image input when the call sends a photo; text-only sessions are lighter.
        expectedInputs: withImage ? [{ type: 'text', languages: ['en'] }, { type: 'image' }] : [{ type: 'text', languages: ['en'] }],
        expectedOutputs: [{ type: 'text', languages: ['en'] }],
        // Aborting this signal destroys the on-device session, so a stuck call frees the model.
        ...(signal ? { signal } : {}),
        ...onDevice.createOptions,
      },
    },
    inCloudParams: { model: CLOUD_MODEL, ...inCloud } as ModelParams,
  });
}
