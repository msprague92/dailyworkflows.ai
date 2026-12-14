import { createAppointmentHandler } from './handler.mjs';

const env = {
  SUPABASE_URL: Deno.env.get('SUPABASE_URL') ?? '',
  SUPABASE_SERVICE_ROLE_KEY: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  WFA_SUPPORT_RESEND_API_KEY: Deno.env.get('WFA_SUPPORT_RESEND_API_KEY') ?? '',
  RESEND_API_KEY: Deno.env.get('RESEND_API_KEY') ?? '',
  ALERT_EMAIL_FROM: Deno.env.get('ALERT_EMAIL_FROM') ?? '',
};

Deno.serve(createAppointmentHandler({ env, log: value => console.warn(JSON.stringify(value)) }));
