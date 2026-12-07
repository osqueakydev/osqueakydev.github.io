// ============================================================
// onlineConfig.js
// ------------------------------------------------------------
// The Supabase project that every page's online features use: the home
// page's sign-in screen and the games (MALOnline, male/onlineServices.js).
// Copy both values from Supabase > Project Settings > API.
//
//   url  the Project URL, e.g. 'https://abcd1234.supabase.co'
//   key  the anon / publishable key. It is public by design (Row Level
//        Security protects the data). NEVER put the service_role key here.
//
// While either is empty, accounts are off: the home page goes straight to
// the game list and games keep their saves in the browser only.
//
//   feedbackEmail  where "Send feedback" reports go when the server can't
//        take them (accounts off, offline, or the send-feedback function
//        not deployed yet): the form then opens the player's own email app
//        addressed here. Reports sent through the server are emailed to the
//        function's FEEDBACK_TO secret (supabase/functions/send-feedback).
// ============================================================
const MALE_ONLINE_CONFIG = {
    url: 'https://qhhnfqmnptjymvxacqio.supabase.co',
    key: 'sb_publishable_jSVqEhr-Y0dY0tmH9LiAcA_P6gEKQ7n',
    feedbackEmail: 'malenginegames@gmail.com',
};
