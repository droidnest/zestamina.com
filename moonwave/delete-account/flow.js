// Moonwave web account deletion: the flow, without the DOM (docs/release/play-console.md § 11).
//
// 1. Email: POST {supabaseUrl}/auth/v1/otp {email, create_user: false}. Every answer except 429, a network failure or a
//    server error shows the same neutral message and moves on to the code, so the page never tells whether an address
//    has an account (Supabase answers 422 for an unknown one, 200 for a known one).
// 2. Code: POST {supabaseUrl}/auth/v1/verify {type: "email", email, token} returns a session; only its access token is
//    kept, in this module's memory, never in any browser storage, cookie or URL.
// 3. Confirm: POST {supabaseUrl}/functions/v1/delete-account with the access token (the same Edge Function the app
//    calls). It is idempotent, so a retry after a lost answer is safe.
//
// ui.js is the thin DOM layer; flow.test.js runs this module with a fake fetch (deno test).

/** Supabase Auth's otp_length (supabase/config.toml). */
export const CODE_LENGTH = 6;
/** Supabase Auth's max_frequency for emails to one address (supabase/config.toml): resending sooner answers 429. */
export const RESEND_COOLDOWN_MS = 60_000;
/** A request with no answer after this long is treated like a network failure. */
export const REQUEST_TIMEOUT_MS = 30_000;

export const STEPS = Object.freeze(["email", "code", "confirm", "done"]);

// ---------------------------------------------------------------------------------------------------------------------
// Strings: one object per language, terms from docs/l10n/glossary.md and the app's account screens. "Moonwave" and
// "Premium" are never translated. {name} placeholders are filled by t().

export const LANGUAGES = Object.freeze([
  { code: "en", name: "English", dir: "ltr" },
  { code: "fr", name: "Français", dir: "ltr" },
  { code: "es", name: "Español", dir: "ltr" },
  { code: "pt-BR", name: "Português (Brasil)", dir: "ltr" },
  { code: "de", name: "Deutsch", dir: "ltr" },
  { code: "ar", name: "العربية", dir: "rtl" },
  { code: "ja", name: "日本語", dir: "ltr" },
]);

export const STRINGS = Object.freeze({
  en: {
    pageTitle: "Delete your Moonwave account",
    intro:
      "If you no longer have the app, you can delete your account here. In the app, go to Account → Account & Security → Delete Account.",
    language: "Language",
    stepOf: "Step {n} of 3",
    emailLabel: "Email address",
    sendCode: "Send code",
    sending: "Sending…",
    codeTitle: "Enter your code",
    codeSent: "If an account uses this address, we sent it a 6-digit code. It expires in 15 minutes.",
    codeLabel: "6-digit code",
    codeFor: "Address: {email}",
    verify: "Continue",
    verifying: "Checking…",
    resend: "Send a new code",
    resendIn: "Send a new code in {seconds} s",
    changeEmail: "Use another address",
    confirmTitle: "Delete your account?",
    confirmIntro: "This permanently deletes your Moonwave account. It can’t be undone. We delete:",
    itemAccount: "Your account and profile",
    itemSettings: "Your settings",
    itemNights: "Your backed-up nights",
    itemPremium: "Your Premium renewal is cancelled, so you won’t be charged again. Premium ends with your account.",
    deviceNote: "Nights stored only on your phone stay there until you delete the app.",
    deleteButton: "Delete my account",
    deleting: "Deleting…",
    keep: "Keep my account",
    doneTitle: "Your account is deleted",
    doneBody:
      "Your Moonwave account and the data stored on our servers are deleted. You can now delete the app from your phone.",
    cancelled: "Nothing was deleted.",
    emailInvalid: "Enter a valid email address.",
    codeFormat: "Enter the 6 digits from the email.",
    codeWrong: "This code is wrong or has expired. Check it or send a new code.",
    rateLimited: "Too many attempts. Wait a few minutes, then try again.",
    offline: "You seem to be offline. Check your connection and try again.",
    generic: "Something went wrong. Try again in a moment.",
    deleteFailed: "We couldn’t delete your account. Try again.",
    sessionExpired: "Your session expired. Enter your email address to get a new code.",
    notConfigured: "This page isn’t available right now. You can delete your account in the app.",
  },
  fr: {
    pageTitle: "Supprimer votre compte Moonwave",
    intro:
      "Si vous n’avez plus l’application, vous pouvez supprimer votre compte ici. Dans l’application : Compte → Compte et sécurité → Supprimer le compte.",
    language: "Langue",
    stepOf: "Étape {n} sur 3",
    emailLabel: "Adresse e-mail",
    sendCode: "Envoyer le code",
    sending: "Envoi…",
    codeTitle: "Saisissez votre code",
    codeSent:
      "Si un compte utilise cette adresse, nous lui avons envoyé un code à 6 chiffres. Il expire dans 15 minutes.",
    codeLabel: "Code à 6 chiffres",
    codeFor: "Adresse : {email}",
    verify: "Continuer",
    verifying: "Vérification…",
    resend: "Envoyer un nouveau code",
    resendIn: "Nouveau code dans {seconds} s",
    changeEmail: "Utiliser une autre adresse",
    confirmTitle: "Supprimer votre compte ?",
    confirmIntro:
      "Votre compte Moonwave sera définitivement supprimé. Cette action est irréversible. Nous supprimons :",
    itemAccount: "Votre compte et votre profil",
    itemSettings: "Vos réglages",
    itemNights: "Vos nuits sauvegardées",
    itemPremium:
      "Le renouvellement de Premium est arrêté, vous ne serez donc plus débité. Premium prend fin avec votre compte.",
    deviceNote:
      "Les nuits enregistrées uniquement sur votre téléphone y restent jusqu’à ce que vous supprimiez l’application.",
    deleteButton: "Supprimer mon compte",
    deleting: "Suppression…",
    keep: "Garder mon compte",
    doneTitle: "Votre compte est supprimé",
    doneBody:
      "Votre compte Moonwave et les données enregistrées sur nos serveurs sont supprimés. Vous pouvez maintenant supprimer l’application de votre téléphone.",
    cancelled: "Rien n’a été supprimé.",
    emailInvalid: "Saisissez une adresse e-mail valide.",
    codeFormat: "Saisissez les 6 chiffres reçus par e-mail.",
    codeWrong: "Ce code est incorrect ou a expiré. Vérifiez-le ou demandez un nouveau code.",
    rateLimited: "Trop de tentatives. Patientez quelques minutes, puis réessayez.",
    offline: "Vous semblez hors connexion. Vérifiez votre connexion et réessayez.",
    generic: "Un problème est survenu. Réessayez dans un instant.",
    deleteFailed: "Nous n’avons pas pu supprimer votre compte. Réessayez.",
    sessionExpired: "Votre session a expiré. Saisissez votre adresse e-mail pour recevoir un nouveau code.",
    notConfigured:
      "Cette page n’est pas disponible pour le moment. Vous pouvez supprimer votre compte dans l’application.",
  },
  es: {
    pageTitle: "Eliminar tu cuenta de Moonwave",
    intro:
      "Si ya no tienes la aplicación, puedes eliminar tu cuenta aquí. En la aplicación: Cuenta → Cuenta y seguridad → Eliminar cuenta.",
    language: "Idioma",
    stepOf: "Paso {n} de 3",
    emailLabel: "Correo electrónico",
    sendCode: "Enviar código",
    sending: "Enviando…",
    codeTitle: "Introduce tu código",
    codeSent: "Si hay una cuenta con esta dirección, le enviamos un código de 6 dígitos. Caduca en 15 minutos.",
    codeLabel: "Código de 6 dígitos",
    codeFor: "Dirección: {email}",
    verify: "Continuar",
    verifying: "Comprobando…",
    resend: "Enviar un código nuevo",
    resendIn: "Nuevo código en {seconds} s",
    changeEmail: "Usar otra dirección",
    confirmTitle: "¿Eliminar tu cuenta?",
    confirmIntro: "Se eliminará para siempre tu cuenta de Moonwave. Esta acción no se puede deshacer. Eliminamos:",
    itemAccount: "Tu cuenta y tu perfil",
    itemSettings: "Tus ajustes",
    itemNights: "Las noches de tu copia de seguridad",
    itemPremium:
      "La renovación de Premium se detiene, así que no se te volverá a cobrar. Premium termina con tu cuenta.",
    deviceNote: "Las noches guardadas solo en tu teléfono se quedan allí hasta que elimines la aplicación.",
    deleteButton: "Eliminar mi cuenta",
    deleting: "Eliminando…",
    keep: "Conservar mi cuenta",
    doneTitle: "Tu cuenta se ha eliminado",
    doneBody:
      "Se han eliminado tu cuenta de Moonwave y los datos guardados en nuestros servidores. Ya puedes eliminar la aplicación de tu teléfono.",
    cancelled: "No se ha eliminado nada.",
    emailInvalid: "Introduce un correo electrónico válido.",
    codeFormat: "Introduce los 6 dígitos del correo.",
    codeWrong: "Este código no es correcto o ha caducado. Revísalo o pide un código nuevo.",
    rateLimited: "Demasiados intentos. Espera unos minutos y vuelve a intentarlo.",
    offline: "Parece que no tienes conexión. Revísala y vuelve a intentarlo.",
    generic: "Algo salió mal. Vuelve a intentarlo en un momento.",
    deleteFailed: "No pudimos eliminar tu cuenta. Vuelve a intentarlo.",
    sessionExpired: "Tu sesión caducó. Introduce tu correo electrónico para recibir un código nuevo.",
    notConfigured: "Esta página no está disponible ahora. Puedes eliminar tu cuenta en la aplicación.",
  },
  "pt-BR": {
    pageTitle: "Excluir sua conta do Moonwave",
    intro:
      "Se você não tem mais o aplicativo, pode excluir sua conta aqui. No aplicativo: Conta → Conta e segurança → Excluir conta.",
    language: "Idioma",
    stepOf: "Etapa {n} de 3",
    emailLabel: "E-mail",
    sendCode: "Enviar código",
    sending: "Enviando…",
    codeTitle: "Digite seu código",
    codeSent: "Se houver uma conta com este endereço, enviamos para ele um código de 6 dígitos. Ele expira em 15 minutos.",
    codeLabel: "Código de 6 dígitos",
    codeFor: "Endereço: {email}",
    verify: "Continuar",
    verifying: "Verificando…",
    resend: "Enviar novo código",
    resendIn: "Novo código em {seconds} s",
    changeEmail: "Usar outro endereço",
    confirmTitle: "Excluir sua conta?",
    confirmIntro: "Isso exclui para sempre sua conta do Moonwave. Não é possível desfazer. Excluímos:",
    itemAccount: "Sua conta e seu perfil",
    itemSettings: "Suas configurações",
    itemNights: "Suas noites no backup",
    itemPremium:
      "A renovação do Premium é interrompida, então você não será cobrado de novo. O Premium termina junto com sua conta.",
    deviceNote: "As noites salvas só no seu celular continuam lá até você excluir o aplicativo.",
    deleteButton: "Excluir minha conta",
    deleting: "Excluindo…",
    keep: "Manter minha conta",
    doneTitle: "Sua conta foi excluída",
    doneBody:
      "Sua conta do Moonwave e os dados salvos nos nossos servidores foram excluídos. Agora você pode excluir o aplicativo do seu celular.",
    cancelled: "Nada foi excluído.",
    emailInvalid: "Digite um e-mail válido.",
    codeFormat: "Digite os 6 dígitos do e-mail.",
    codeWrong: "Este código está errado ou expirou. Confira ou peça um novo código.",
    rateLimited: "Muitas tentativas. Aguarde alguns minutos e tente de novo.",
    offline: "Parece que você está sem conexão. Verifique sua internet e tente de novo.",
    generic: "Algo deu errado. Tente de novo daqui a pouco.",
    deleteFailed: "Não foi possível excluir sua conta. Tente de novo.",
    sessionExpired: "Sua sessão expirou. Digite seu e-mail para receber um novo código.",
    notConfigured: "Esta página não está disponível agora. Você pode excluir sua conta no aplicativo.",
  },
  de: {
    pageTitle: "Dein Moonwave-Konto löschen",
    intro:
      "Wenn du die App nicht mehr hast, kannst du dein Konto hier löschen. In der App: Konto → Konto & Sicherheit → Konto löschen.",
    language: "Sprache",
    stepOf: "Schritt {n} von 3",
    emailLabel: "E-Mail-Adresse",
    sendCode: "Code senden",
    sending: "Wird gesendet …",
    codeTitle: "Code eingeben",
    codeSent:
      "Wenn ein Konto diese Adresse nutzt, haben wir einen 6-stelligen Code an sie gesendet. Er läuft in 15 Minuten ab.",
    codeLabel: "6-stelliger Code",
    codeFor: "Adresse: {email}",
    verify: "Weiter",
    verifying: "Wird geprüft …",
    resend: "Neuen Code senden",
    resendIn: "Neuer Code in {seconds} s",
    changeEmail: "Andere Adresse verwenden",
    confirmTitle: "Dein Konto löschen?",
    confirmIntro:
      "Damit wird dein Moonwave-Konto endgültig gelöscht. Das lässt sich nicht rückgängig machen. Wir löschen:",
    itemAccount: "Dein Konto und dein Profil",
    itemSettings: "Deine Einstellungen",
    itemNights: "Deine gesicherten Nächte",
    itemPremium: "Die Verlängerung von Premium endet, dir wird nichts mehr berechnet. Premium endet mit deinem Konto.",
    deviceNote: "Nächte, die nur auf deinem Handy gespeichert sind, bleiben dort, bis du die App löschst.",
    deleteButton: "Mein Konto löschen",
    deleting: "Wird gelöscht …",
    keep: "Konto behalten",
    doneTitle: "Dein Konto ist gelöscht",
    doneBody:
      "Dein Moonwave-Konto und die auf unseren Servern gespeicherten Daten sind gelöscht. Du kannst die App jetzt von deinem Handy löschen.",
    cancelled: "Es wurde nichts gelöscht.",
    emailInvalid: "Gib eine gültige E-Mail-Adresse ein.",
    codeFormat: "Gib die 6 Ziffern aus der E-Mail ein.",
    codeWrong: "Dieser Code ist falsch oder abgelaufen. Prüfe ihn oder fordere einen neuen Code an.",
    rateLimited: "Zu viele Versuche. Warte ein paar Minuten und versuch es dann noch einmal.",
    offline: "Du scheinst offline zu sein. Prüfe deine Verbindung und versuch es noch einmal.",
    generic: "Etwas ist schiefgelaufen. Versuch es gleich noch einmal.",
    deleteFailed: "Dein Konto konnte nicht gelöscht werden. Versuch es noch einmal.",
    sessionExpired: "Deine Sitzung ist abgelaufen. Gib deine E-Mail-Adresse ein, um einen neuen Code zu erhalten.",
    notConfigured: "Diese Seite ist gerade nicht verfügbar. Du kannst dein Konto in der App löschen.",
  },
  ar: {
    pageTitle: "حذف حسابك في Moonwave",
    intro:
      "إذا لم يعد التطبيق لديك، يمكنك حذف حسابك من هنا. في التطبيق: الحساب ← الحساب والأمان ← حذف الحساب.",
    language: "اللغة",
    stepOf: "الخطوة {n} من 3",
    emailLabel: "البريد الإلكتروني",
    sendCode: "أرسل الرمز",
    sending: "جارٍ الإرسال…",
    codeTitle: "أدخل الرمز",
    codeSent:
      "إذا كان هناك حساب يستخدم هذا العنوان، فقد أرسلنا إليه رمزًا من 6 أرقام. تنتهي صلاحية الرمز خلال 15 دقيقة.",
    codeLabel: "الرمز المكوّن من 6 أرقام",
    codeFor: "العنوان: {email}",
    verify: "متابعة",
    verifying: "جارٍ التحقق…",
    resend: "أرسل رمزًا جديدًا",
    resendIn: "رمز جديد بعد {seconds} ث",
    changeEmail: "استخدم عنوانًا آخر",
    confirmTitle: "هل تريد حذف حسابك؟",
    confirmIntro: "سيؤدي هذا إلى حذف حسابك في Moonwave نهائيًا، ولا يمكن التراجع عن ذلك. سنحذف:",
    itemAccount: "حسابك وملفك الشخصي",
    itemSettings: "إعداداتك",
    itemNights: "لياليك المحفوظة في النسخة الاحتياطية",
    itemPremium: "يتوقف تجديد Premium، فلن يتم خصم أي مبلغ منك مجددًا. ينتهي Premium مع حسابك.",
    deviceNote: "الليالي المحفوظة على هاتفك فقط تبقى عليه إلى أن تحذف التطبيق.",
    deleteButton: "احذف حسابي",
    deleting: "جارٍ الحذف…",
    keep: "أبقِ حسابي",
    doneTitle: "تم حذف حسابك",
    doneBody: "تم حذف حسابك في Moonwave والبيانات المخزنة على خوادمنا. يمكنك الآن حذف التطبيق من هاتفك.",
    cancelled: "لم يُحذف أي شيء.",
    emailInvalid: "أدخل بريدًا إلكترونيًا صحيحًا.",
    codeFormat: "أدخل الأرقام الستة الواردة في الرسالة.",
    codeWrong: "هذا الرمز غير صحيح أو انتهت صلاحيته. تحقّق منه أو اطلب رمزًا جديدًا.",
    rateLimited: "محاولات كثيرة جدًا. انتظر بضع دقائق ثم حاول مجددًا.",
    offline: "يبدو أنك غير متصل بالإنترنت. تحقّق من اتصالك وحاول مجددًا.",
    generic: "حدث خطأ ما. حاول مجددًا بعد قليل.",
    deleteFailed: "تعذّر حذف حسابك. حاول مجددًا.",
    sessionExpired: "انتهت صلاحية الجلسة. أدخل بريدك الإلكتروني لتلقي رمز جديد.",
    notConfigured: "هذه الصفحة غير متاحة حاليًا. يمكنك حذف حسابك من التطبيق.",
  },
  ja: {
    pageTitle: "Moonwaveアカウントの削除",
    intro:
      "アプリがお手元にない場合は、このページでアカウントを削除できます。アプリでは「アカウント」→「アカウントとセキュリティ」→「アカウントを削除」から削除できます。",
    language: "言語",
    stepOf: "ステップ {n}/3",
    emailLabel: "メールアドレス",
    sendCode: "コードを送信",
    sending: "送信中…",
    codeTitle: "コードを入力",
    codeSent: "このアドレスを使用しているアカウントがある場合は、6桁のコードを送信しました。有効期限は15分です。",
    codeLabel: "6桁のコード",
    codeFor: "アドレス：{email}",
    verify: "次へ",
    verifying: "確認中…",
    resend: "新しいコードを送信",
    resendIn: "{seconds}秒後に新しいコードを送信できます",
    changeEmail: "別のアドレスを使う",
    confirmTitle: "アカウントを削除しますか？",
    confirmIntro: "Moonwaveアカウントが完全に削除されます。この操作は元に戻せません。削除されるもの：",
    itemAccount: "アカウントとプロフィール",
    itemSettings: "設定",
    itemNights: "バックアップされた夜の記録",
    itemPremium: "Premiumの自動更新が停止し、今後請求されることはありません。Premiumはアカウントとともに終了します。",
    deviceNote: "スマートフォン内にだけ保存されている夜の記録は、アプリを削除するまで残ります。",
    deleteButton: "アカウントを削除する",
    deleting: "削除中…",
    keep: "アカウントを残す",
    doneTitle: "アカウントを削除しました",
    doneBody: "Moonwaveアカウントと、サーバーに保存されていたデータを削除しました。スマートフォンからアプリを削除できます。",
    cancelled: "何も削除されていません。",
    emailInvalid: "有効なメールアドレスを入力してください。",
    codeFormat: "メールに記載された6桁の数字を入力してください。",
    codeWrong: "コードが正しくないか、有効期限が切れています。確認するか、新しいコードを送信してください。",
    rateLimited: "試行回数が多すぎます。数分待ってから、もう一度お試しください。",
    offline: "オフラインのようです。接続を確認して、もう一度お試しください。",
    generic: "問題が発生しました。しばらくしてから、もう一度お試しください。",
    deleteFailed: "アカウントを削除できませんでした。もう一度お試しください。",
    sessionExpired: "セッションの有効期限が切れました。メールアドレスを入力して、新しいコードを受け取ってください。",
    notConfigured: "このページは現在ご利用いただけません。アカウントはアプリから削除できます。",
  },
});

/** The string for key in lang (English as the fallback), with its {name} placeholders filled. */
export function t(lang, key, vars = {}) {
  const template = STRINGS[lang]?.[key] ?? STRINGS.en[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match));
}

/**
 * The page language: the explicit choice (?lang=) if supported, else the first of navigator.languages that matches a
 * supported language by full tag or by primary subtag (any Portuguese gets pt-BR), else English.
 */
export function pickLanguage(preferred = [], explicit = null) {
  const supported = LANGUAGES.map((language) => language.code);
  const match = (tag) => {
    if (typeof tag !== "string" || tag.length === 0) return null;
    const lower = tag.toLowerCase();
    const exact = supported.find((code) => code.toLowerCase() === lower);
    if (exact) return exact;
    const primary = lower.split("-")[0];
    return supported.find((code) => code.toLowerCase().split("-")[0] === primary) ?? null;
  };
  return match(explicit) ?? preferred.map(match).find((code) => code !== null) ?? "en";
}

export function directionOf(lang) {
  return LANGUAGES.find((language) => language.code === lang)?.dir ?? "ltr";
}

// ---------------------------------------------------------------------------------------------------------------------
// Configuration (config.js, written at deploy time from the repository variables; config.example.js shows its shape).

/** The normalized configuration, or null when it is missing, still a placeholder or not an https Supabase URL. */
export function readConfig(raw) {
  if (!raw || typeof raw !== "object") return null;
  const supabaseUrl = typeof raw.supabaseUrl === "string" ? raw.supabaseUrl.trim().replace(/\/+$/, "") : "";
  const publishableKey = typeof raw.publishableKey === "string" ? raw.publishableKey.trim() : "";
  const functionRegion = typeof raw.functionRegion === "string" ? raw.functionRegion.trim() : "";
  if (!/^https:\/\/[^/<>\s]+$/.test(supabaseUrl) || publishableKey.length === 0 || /[<>\s]/.test(publishableKey)) {
    return null;
  }
  return { supabaseUrl, publishableKey, functionRegion: /^[a-z0-9-]+$/.test(functionRegion) ? functionRegion : null };
}

// ---------------------------------------------------------------------------------------------------------------------
// Input checks.

export function normalizeEmail(value) {
  return String(value ?? "").trim();
}

/** Deliberately loose: one @, something on each side, a dot in the domain, no spaces. Supabase has the last word. */
export function isValidEmail(email) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/** The code as typed or pasted, without spaces or dashes. */
export function normalizeCode(value) {
  return String(value ?? "").replace(/[\s-]/g, "");
}

export function isValidCode(code) {
  return new RegExp(`^\\d{${CODE_LENGTH}}$`).test(code);
}

// ---------------------------------------------------------------------------------------------------------------------
// Requests: { url, init } for fetch.

export function buildOtpRequest(config, email) {
  return {
    url: `${config.supabaseUrl}/auth/v1/otp`,
    init: {
      method: "POST",
      headers: { apikey: config.publishableKey, "Content-Type": "application/json" },
      body: JSON.stringify({ email, create_user: false }),
    },
  };
}

export function buildVerifyRequest(config, email, token) {
  return {
    url: `${config.supabaseUrl}/auth/v1/verify`,
    init: {
      method: "POST",
      headers: { apikey: config.publishableKey, "Content-Type": "application/json" },
      body: JSON.stringify({ type: "email", email, token }),
    },
  };
}

export function buildDeleteRequest(config, accessToken) {
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    apikey: config.publishableKey,
    "Content-Type": "application/json",
  };
  // ADR-B36: Edge Functions run in the database's EU region.
  if (config.functionRegion) headers["x-region"] = config.functionRegion;
  return {
    url: `${config.supabaseUrl}/functions/v1/delete-account`,
    init: { method: "POST", headers, body: "{}" },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Responses → events. An outcome is { network: true } or { status, body } (body: parsed JSON or null).

export function otpEvent(outcome, now) {
  if (outcome.network) return { type: "OFFLINE" };
  if (outcome.status === 429) return { type: "RATE_LIMITED" };
  if (outcome.status >= 500) return { type: "FAILED", notice: "generic" };
  // 2xx for a known address, 4xx (422 "otp_disabled" / signups not allowed) for an unknown one: the same answer.
  return { type: "CODE_SENT", at: now };
}

export function verifyEvent(outcome) {
  if (outcome.network) return { type: "OFFLINE" };
  if (outcome.status === 429) return { type: "RATE_LIMITED" };
  if (outcome.status >= 200 && outcome.status < 300) {
    const token = outcome.body?.access_token;
    return typeof token === "string" && token.length > 0
      ? { type: "VERIFIED", accessToken: token }
      : { type: "FAILED", notice: "generic" };
  }
  if (outcome.status >= 400 && outcome.status < 500) return { type: "CODE_REJECTED" };
  return { type: "FAILED", notice: "generic" };
}

export function deleteEvent(outcome) {
  if (outcome.network) return { type: "OFFLINE" };
  if (outcome.status >= 200 && outcome.status < 300) return { type: "DELETED" };
  if (outcome.status === 401) return { type: "SESSION_EXPIRED" };
  if (outcome.status === 429) return { type: "RATE_LIMITED" };
  return { type: "FAILED", notice: "deleteFailed" };
}

// ---------------------------------------------------------------------------------------------------------------------
// State machine.
//
// step:   email → code → confirm → done
// status: idle | loading | sent | error | offline | rateLimited | success
// notice: the STRINGS key shown in the status region, or null.

export function initialState() {
  return { step: "email", status: "idle", notice: null, email: "", accessToken: null, codeSentAt: null };
}

const NOTICE_STATUS = { OFFLINE: ["offline", "offline"], RATE_LIMITED: ["rateLimited", "rateLimited"] };

export function reduce(state, event) {
  switch (event.type) {
    case "EMAIL_INVALID":
      return { ...state, status: "error", notice: "emailInvalid" };
    case "CODE_INVALID":
      return { ...state, status: "error", notice: "codeFormat" };
    case "REQUEST":
      return { ...state, status: "loading", notice: null, ...(event.email === undefined ? {} : { email: event.email }) };
    case "CODE_SENT":
      return { ...state, step: "code", status: "sent", notice: "codeSent", codeSentAt: event.at, accessToken: null };
    case "VERIFIED":
      return { ...state, step: "confirm", status: "idle", notice: null, accessToken: event.accessToken };
    case "CODE_REJECTED":
      return { ...state, status: "error", notice: "codeWrong" };
    case "DELETED":
      return { ...initialState(), step: "done", status: "success" };
    case "SESSION_EXPIRED":
      return { ...state, step: "email", status: "error", notice: "sessionExpired", accessToken: null, codeSentAt: null };
    case "OFFLINE":
    case "RATE_LIMITED": {
      const [status, notice] = NOTICE_STATUS[event.type];
      return { ...state, status, notice };
    }
    case "FAILED":
      return { ...state, status: "error", notice: event.notice ?? "generic" };
    case "CHANGE_EMAIL":
      return { ...state, step: "email", status: "idle", notice: null, accessToken: null, codeSentAt: null };
    case "CANCEL":
      return { ...initialState(), email: state.email, notice: "cancelled" };
    default:
      return state;
  }
}

/** Milliseconds before another code may be requested (0 when it may). */
export function resendWaitMs(state, now) {
  if (state.codeSentAt === null) return 0;
  return Math.max(0, state.codeSentAt + RESEND_COOLDOWN_MS - now);
}

// ---------------------------------------------------------------------------------------------------------------------
// The flow: the state machine plus its requests. deps: { config, fetch, now }.

async function send(fetchFn, request) {
  const init = { ...request.init, credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer" };
  if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
    init.signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  }
  let response;
  try {
    response = await fetchFn(request.url, init);
  } catch {
    return { network: true };
  }
  let body = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  return { status: response.status, body };
}

export function createFlow({ config, fetch: fetchFn, now = () => Date.now() }) {
  let state = initialState();
  const listeners = new Set();

  const dispatch = (event) => {
    state = reduce(state, event);
    for (const listener of listeners) listener(state);
    return state;
  };
  const busy = () => state.status === "loading";

  const requestCode = async (email) => {
    dispatch({ type: "REQUEST", email });
    const outcome = await send(fetchFn, buildOtpRequest(config, email));
    return dispatch(otpEvent(outcome, now()));
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    resendWaitMs: () => resendWaitMs(state, now()),

    async submitEmail(value) {
      if (busy() || state.step !== "email") return state;
      const email = normalizeEmail(value);
      if (!isValidEmail(email)) return dispatch({ type: "EMAIL_INVALID" });
      return await requestCode(email);
    },

    async resendCode() {
      if (busy() || state.step !== "code" || resendWaitMs(state, now()) > 0) return state;
      return await requestCode(state.email);
    },

    async submitCode(value) {
      if (busy() || state.step !== "code") return state;
      const code = normalizeCode(value);
      if (!isValidCode(code)) return dispatch({ type: "CODE_INVALID" });
      dispatch({ type: "REQUEST" });
      const outcome = await send(fetchFn, buildVerifyRequest(config, state.email, code));
      return dispatch(verifyEvent(outcome));
    },

    async confirmDelete() {
      if (busy() || state.step !== "confirm" || !state.accessToken) return state;
      dispatch({ type: "REQUEST" });
      const outcome = await send(fetchFn, buildDeleteRequest(config, state.accessToken));
      return dispatch(deleteEvent(outcome));
    },

    changeEmail() {
      if (busy() || state.step !== "code") return state;
      return dispatch({ type: "CHANGE_EMAIL" });
    },

    /** "Keep my account": forgets the token and goes back to the start. */
    cancel() {
      if (busy() || state.step !== "confirm") return state;
      return dispatch({ type: "CANCEL" });
    },
  };
}
