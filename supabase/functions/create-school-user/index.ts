// ============================================================================
// The Blossoms Global School — Admin-Only User Provisioning Edge Function
// Path: supabase/functions/create-school-user/index.ts
//
// Safely creates a Supabase Auth user for a student or teacher WITHOUT
// logging out the currently signed-in School Admin / Super Admin, then:
//   1. Upserts public.profiles with the verified role ('student' | 'teacher')
//      and matching school_id.
//   2. Links profile_id on public.students or public.teachers.
//   3. Rolls back the Auth user if any DB step fails.
//   4. Writes an audit entry to public.activity_logs (never logs passwords).
// ============================================================================

import { createClient } from 'jsr:@supabase/supabase-js@2';

const SCHOOL_LOGIN_DOMAIN = 'blossoms.school';
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface CreateSchoolUserPayload {
  role?: unknown;
  record_id?: unknown;
  email?: unknown;
  password?: unknown;
  full_name?: unknown;
  phone?: unknown;
  preferred_language?: unknown;
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json',
    },
  });
}

function normalizeEmail(rawInput: string): string {
  const trimmed = rawInput.trim().toLowerCase();
  if (!trimmed) return '';
  if (trimmed.includes('@')) return trimmed;
  const normalizedId = trimmed.replace(/[\s-]+/g, '');
  return normalizedId ? `${normalizedId}@${SCHOOL_LOGIN_DOMAIN}` : '';
}

function emptyToNull(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200, headers: CORS_HEADERS });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed. Use POST.' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim();
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')?.trim();
  const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim();

  if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceRoleKey) {
    return jsonResponse(
      {
        error:
          'Edge Function is missing SUPABASE_URL, SUPABASE_ANON_KEY, or SUPABASE_SERVICE_ROLE_KEY.',
      },
      500
    );
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader || !authHeader.toLowerCase().startsWith('bearer ')) {
    return jsonResponse({ error: 'Missing Authorization bearer token.' }, 401);
  }

  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    return jsonResponse({ error: 'Empty Authorization bearer token.' }, 401);
  }

  // 1. Verify caller identity using their JWT (never trust client-supplied user IDs or roles)
  const callerClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  const {
    data: { user: callerUser },
    error: callerAuthError,
  } = await callerClient.auth.getUser(token);

  if (callerAuthError || !callerUser) {
    return jsonResponse(
      {
        error: callerAuthError
          ? `Invalid or expired authentication token: ${callerAuthError.message}`
          : 'Invalid or expired authentication token.',
      },
      401
    );
  }

  // Service-role client for privileged admin operations (bypasses RLS, isolated server-side)
  const adminClient = createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    db: {
      schema: 'public',
    },
  });

  // 2. Verify caller profile role & active status from public.profiles via service role client
  const { data: callerProfile, error: callerProfileError } = await adminClient
    .from('profiles')
    .select('id, school_id, email, role, is_active')
    .eq('id', callerUser.id)
    .maybeSingle();

  if (callerProfileError) {
    console.error('Failed to verify caller profile:', callerProfileError);
    return jsonResponse(
      {
        error: `Unable to verify administrator profile: ${callerProfileError.message}`,
        code: callerProfileError.code ?? null,
        details: callerProfileError.details ?? null,
        hint: callerProfileError.hint ?? null,
        caller_user_id: callerUser.id,
      },
      500
    );
  }

  if (!callerProfile) {
    console.error('No public.profiles row found for caller:', {
      id: callerUser.id,
      email: callerUser.email,
    });
    return jsonResponse(
      {
        error: `Unable to verify administrator profile: no row found in public.profiles for user id ${callerUser.id} (${callerUser.email ?? 'no email'}).`,
        caller_user_id: callerUser.id,
        caller_email: callerUser.email ?? null,
      },
      403
    );
  }

  const callerRole = String(callerProfile.role ?? '').trim().toLowerCase();
  if (
    callerProfile.is_active !== true ||
    (callerRole !== 'super_admin' && callerRole !== 'school_admin')
  ) {
    return jsonResponse(
      {
        error: `Forbidden. Role "${String(callerProfile.role)}" (is_active=${String(callerProfile.is_active)}) cannot create logins. Only active School Admins or Super Admins are allowed.`,
      },
      403
    );
  }

  // 3. Parse and validate request payload
  let payload: CreateSchoolUserPayload;
  try {
    payload = (await req.json()) as CreateSchoolUserPayload;
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  const role =
    payload.role === 'student' || payload.role === 'teacher'
      ? payload.role
      : null;
  if (!role) {
    return jsonResponse(
      { error: 'Invalid role. Only "student" and "teacher" logins can be provisioned here.' },
      400
    );
  }

  const recordId =
    typeof payload.record_id === 'string' ? payload.record_id.trim() : '';
  if (!UUID_REGEX.test(recordId)) {
    return jsonResponse({ error: 'A valid record_id (UUID) is required.' }, 400);
  }

  const email =
    typeof payload.email === 'string' ? normalizeEmail(payload.email) : '';
  if (!EMAIL_REGEX.test(email)) {
    return jsonResponse(
      { error: 'Please provide a valid email address or Admission/Employee ID.' },
      400
    );
  }

  const password =
    typeof payload.password === 'string' ? payload.password : '';
  if (password.length < 6) {
    return jsonResponse(
      { error: 'Password must be at least 6 characters long.' },
      400
    );
  }

  const preferredLanguage =
    payload.preferred_language === 'hi' ? 'hi' : 'en';

  // 4. Fetch target student/teacher row & verify school scope + unlinked status
  const table = role === 'student' ? 'students' : 'teachers';
  const selectColumns =
    role === 'student'
      ? 'id, school_id, profile_id, first_name, last_name, admission_number, phone, father_phone, mother_phone, guardian_phone'
      : 'id, school_id, profile_id, first_name, last_name, employee_code, designation, phone';

  const { data: targetRow, error: targetError } = await adminClient
    .from(table)
    .select(selectColumns)
    .eq('id', recordId)
    .maybeSingle();

  if (targetError) {
    return jsonResponse(
      { error: `Failed to fetch ${role} record: ${targetError.message}` },
      500
    );
  }

  if (!targetRow) {
    return jsonResponse({ error: `${role === 'student' ? 'Student' : 'Teacher'} record not found.` }, 404);
  }

  if (
    callerRole === 'school_admin' &&
    targetRow.school_id !== callerProfile.school_id
  ) {
    return jsonResponse(
      { error: 'Forbidden. You can only create logins for users in your own school.' },
      403
    );
  }

  if (targetRow.profile_id) {
    return jsonResponse(
      { error: `This ${role} already has a linked login account.` },
      409
    );
  }

  const recordName = [targetRow.first_name, targetRow.last_name]
    .filter(Boolean)
    .join(' ')
    .trim();
  const fullName =
    (typeof payload.full_name === 'string' && payload.full_name.trim()) ||
    recordName ||
    (role === 'student' ? 'Student' : 'Teacher');

  const fallbackPhone =
    role === 'student'
      ? (targetRow as {
          phone?: string | null;
          father_phone?: string | null;
          mother_phone?: string | null;
          guardian_phone?: string | null;
        }).phone ||
        (targetRow as { father_phone?: string | null }).father_phone ||
        (targetRow as { mother_phone?: string | null }).mother_phone ||
        (targetRow as { guardian_phone?: string | null }).guardian_phone ||
        null
      : (targetRow as { phone?: string | null }).phone || null;

  const phone = emptyToNull(
    typeof payload.phone === 'string' ? payload.phone : fallbackPhone
  );

  const designation =
    role === 'student'
      ? 'Student'
      : emptyToNull((targetRow as { designation?: string | null }).designation) ||
        'Teacher';

  const loginCode =
    role === 'student'
      ? (targetRow as { admission_number: string }).admission_number
      : (targetRow as { employee_code: string }).employee_code;

  // 5. Create Supabase Auth user with email_confirm=true so synthetic
  //    @blossoms.school logins work immediately without inbox verification.
  const { data: createdData, error: createUserError } =
    await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        preferred_language: preferredLanguage,
      },
    });

  if (createUserError || !createdData.user) {
    const message =
      createUserError?.message || 'Failed to create authentication user.';
    const isDuplicate =
      message.toLowerCase().includes('already') ||
      message.toLowerCase().includes('registered') ||
      message.toLowerCase().includes('exists');
    return jsonResponse({ error: message }, isDuplicate ? 409 : 400);
  }

  const newUserId = createdData.user.id;

  // 6. Upsert public.profiles (on_auth_user_created trigger may have already inserted a row
  //    defaulting role='student' and school_id=null, so upsert guarantees exact values).
  const { error: profileUpsertError } = await adminClient
    .from('profiles')
    .upsert(
      {
        id: newUserId,
        school_id: targetRow.school_id,
        full_name: fullName,
        email,
        phone,
        role,
        designation,
        preferred_language: preferredLanguage,
        is_active: true,
      },
      { onConflict: 'id' }
    );

  if (profileUpsertError) {
    await adminClient.auth.admin.deleteUser(newUserId);
    return jsonResponse(
      { error: `Failed to save profile record: ${profileUpsertError.message}` },
      500
    );
  }

  // 7. Link profile_id on public.students or public.teachers atomically (only if still null)
  const { data: linkedRows, error: linkError } = await adminClient
    .from(table)
    .update({ profile_id: newUserId })
    .eq('id', recordId)
    .is('profile_id', null)
    .select('id');

  if (linkError || !linkedRows || linkedRows.length === 0) {
    await adminClient.auth.admin.deleteUser(newUserId);
    return jsonResponse(
      {
        error: linkError
          ? `Failed to link login to ${role}: ${linkError.message}`
          : `This ${role} was already linked to another login.`,
      },
      linkError ? 500 : 409
    );
  }

  // 8. Best-effort audit trail (never stores plaintext password)
  try {
    await adminClient.from('activity_logs').insert({
      school_id: targetRow.school_id,
      actor_id: callerUser.id,
      actor_role: callerProfile.role,
      action: 'create_login',
      entity_type: role,
      entity_id: recordId,
      description: `Created portal login (${email}) for ${role} ${fullName} (${loginCode}).`,
      metadata: {
        created_user_id: newUserId,
        login_email: email,
        login_code: loginCode,
        assigned_role: role,
      },
    });
  } catch {
    // Non-fatal: do not fail provisioning if audit logging fails
  }

  return jsonResponse(
    {
      user_id: newUserId,
      email,
      role,
      record_id: recordId,
      full_name: fullName,
      login_code: loginCode,
    },
    201
  );
});
