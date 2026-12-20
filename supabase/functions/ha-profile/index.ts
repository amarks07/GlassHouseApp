// Supabase Edge Function: makes the login for a Haus Marks profile.
//
// The app signs in with Home Assistant. For each Home Assistant user it keeps a random profile
// id + key in that user's own Home Assistant storage (so only that user can read them), then asks
// this function to make sure a matching Supabase user exists, and signs in with id + key. This
// way nobody makes a separate account, and public sign-ups can stay turned off.
//
// Deploy: supabase functions deploy ha-profile
// It uses the SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY that Supabase provides to functions.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  let id: unknown, key: unknown;
  try {
    ({ id, key } = await req.json());
  } catch {
    return json({ error: 'Send JSON: { id, key }' }, 400);
  }
  if (typeof id !== 'string' || !/^[0-9a-f]{32}$/.test(id) || typeof key !== 'string' || !/^[0-9a-f]{64}$/.test(key)) {
    return json({ error: 'id must be 32 and key 64 lowercase hex characters' }, 400);
  }

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  // Creating an existing user fails harmlessly: signing in still needs the key, which only
  // the Home Assistant user has.
  const { error } = await admin.auth.admin.createUser({
    email: `${id}@ha-users.invalid`,
    password: key,
    email_confirm: true,
    app_metadata: { kind: 'haus-marks-profile' },
  });
  if (error && !/already (been )?registered|already exists/i.test(error.message)) {
    return json({ error: error.message }, 500);
  }
  return json({ ok: true });
});
