// ============================================================================
// Supabase configuration — fill these in with values from your Supabase project
//   Dashboard → Project Settings → API
//
// The anon key is safe to ship to the browser (it's gated by RLS policies).
// Do NOT put the service_role key here.
// ============================================================================
window.SUPABASE_URL      = "https://wtrzrafurboyebkqfzrk.supabase.co";
window.SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Ind0cnpyYWZ1cmJveWVia3FmenJrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg3NDcyMjYsImV4cCI6MjA5NDMyMzIyNn0.vkJAwHw3iBTP-5A7MPWboBOn5dWLCKsOQVhw_M0s-NY";

// Set to true on first deploy so the app pushes the bundled RAW seed data into
// the empty Supabase table. After the seed has been written once, flip this
// back to false (or leave true — it only seeds when the table is empty).
window.SUPABASE_SEED_ON_EMPTY = true;
