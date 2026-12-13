import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import { staffEmail, staffName } from '../../../docs/staff-identity.js';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function respond(body: Record<string, unknown>, status = 200) {
  return Response.json(body, { status, headers: { ...cors, 'Cache-Control': 'no-store' } });
}

class StaffError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function provisionStaff(db: SupabaseClient, input: unknown, password: unknown) {
  if (typeof input !== 'string' || typeof password !== 'string') throw new StaffError('invalid_staff_input', 400);
  const { name, key } = staffName(input);
  if (!key || name.length > 100 || !/\p{L}/u.test(key) || name.includes('@')) {
    throw new StaffError('invalid_staff_name', 400);
  }
  if (password.length < 8 || password.length > 72) throw new StaffError('invalid_staff_password', 400);

  const { data: existing, error: lookupError } = await db.from('ai_staff_accounts')
    .select('user_id').eq('login_key', key).maybeSingle();
  if (lookupError) throw new StaffError('staff_lookup_failed', 503);
  if (existing) return { state: 'exists' };

  const email = await staffEmail(key);
  const { error: authError } = await db.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { name },
    app_metadata: { mofid_ai_login_key: key },
  });
  if (authError && !['email_exists', 'user_already_exists'].includes(authError.code || '')) {
    if (authError.code === 'weak_password' || authError.code === 'validation_failed') {
      throw new StaffError('invalid_staff_password', 400);
    }
    throw new StaffError('staff_creation_failed', 503);
  }

  // The registration routine only accepts Auth accounts marked by this server.
  const { error: registrationError } = await db.rpc('ai_register_staff_account', {
    p_login_name: name,
    p_login_key: key,
    p_email: email,
  });
  if (registrationError?.code === 'P0002') throw new StaffError('staff_alias_unavailable', 409);
  if (registrationError) throw new StaffError('staff_registration_failed', 503);
  return { state: 'created' };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return respond({ error: 'method_not_allowed' }, 405);
  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) return respond({ error: 'staff_service_unavailable' }, 503);
  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  try {
    const raw = await req.text();
    if (raw.length > 4096) return respond({ error: 'invalid_staff_input' }, 400);
    let input: Record<string, unknown>;
    try {
      input = JSON.parse(raw);
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error();
    } catch {
      return respond({ error: 'invalid_staff_input' }, 400);
    }

    // Staff administrator authentication.
    const bearer = req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
    if (!bearer) return respond({ error: 'unauthenticated' }, 401);
    const { data: identity, error: authError } = await db.auth.getUser(bearer);
    if (authError || !identity.user) return respond({ error: 'unauthenticated' }, 401);
    const uid = identity.user.id;
    const [membership, setup] = await Promise.all([
      db.from('ai_members').select('role').eq('user_id', uid).maybeSingle(),
      db.from('ai_staff_accounts').select('must_change_password').eq('user_id', uid).maybeSingle(),
    ]);
    if (membership.error || setup.error) return respond({ error: 'staff_service_unavailable' }, 503);
    if (membership.data?.role !== 'admin' || setup.data?.must_change_password) {
      return respond({ error: 'admin_required' }, 403);
    }
    if (input.action !== 'create') return respond({ error: 'invalid_staff_input' }, 400);
    return respond(await provisionStaff(db, input.name, input.password));
  } catch (error) {
    if (error instanceof StaffError) return respond({ error: error.message }, error.status);
    return respond({ error: 'staff_service_unavailable' }, 503);
  }
});
