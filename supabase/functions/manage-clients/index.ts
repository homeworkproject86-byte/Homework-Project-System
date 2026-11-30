import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const reply = (body: object, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, "Content-Type": "application/json" }
});
const usernamePattern = /^[a-z0-9][a-z0-9_.-]{2,39}$/;
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return reply({ message: "Method not allowed" }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const publicKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const opts = { auth: { persistSession: false, autoRefreshToken: false } };
    const auth = createClient(url, publicKey, opts);
    const service = createClient(url, serviceKey, opts);
    const data = await req.json();
    const username = typeof data.username === "string" ? data.username.trim().toLowerCase() : "";
    const password = typeof data.password === "string" ? data.password : "";
    if (data.action === "login") {
      if (!usernamePattern.test(username) || !password || password.length > 128)
        return reply({ message: "Username atau password salah." }, 401);
      const { data: profile, error } = await service.from("profiles").select("email").eq("username", username).eq("role", "client").maybeSingle();
      if (error) return reply({ message: "Login sementara tidak tersedia." }, 503);
      if (!profile) return reply({ message: "Username atau password salah." }, 401);
      const result = await auth.auth.signInWithPassword({ email: profile.email, password });
      if (result.error || !result.data.session)
        return reply({ message: result.error?.status === 429 ? "Terlalu banyak percobaan. Coba lagi nanti." : "Username atau password salah." }, result.error?.status === 429 ? 429 : 401);
      return reply(result.data.session);
    }
    if (!["create","update","reset_password"].includes(data.action)) return reply({ message: "Action tidak dikenal." }, 400);
    const token = req.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) return reply({ message: "Login Admin diperlukan." }, 401);
    const { data: caller, error: callerError } = await auth.auth.getUser(token);
    if (callerError || !caller.user) return reply({ message: "Sesi tidak valid." }, 401);
    const { data: role, error: roleError } = await service.from("profiles").select("role").eq("id", caller.user.id).single();
    if (roleError || role?.role !== "admin") return reply({ message: "Hanya Admin yang dapat mengelola client." }, 403);
    if (data.action === "update" || data.action === "reset_password") {
      const id = typeof data.id === "string" ? data.id : "";
      const { data: target, error: targetError } = await service.from("profiles").select("id,role").eq("id", id).maybeSingle();
      if (targetError || !target || target.role !== "client") return reply({ message: "Client tidak ditemukan." }, 404);
      if (data.action === "reset_password") {
        if (password.length < 8 || password.length > 128) return reply({message:"Password 8–128 karakter diperlukan."},400);
        const result = await service.auth.admin.updateUserById(id,{password});
        if (result.error) return reply({message:"Reset password gagal."},400);
        return reply({message:"Password diperbarui."});
      }
      const name = typeof data.name === "string" ? data.name.trim() : "";
      const email = typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
      if (!name || name.length>120 || (username&&!usernamePattern.test(username)) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>254)
        return reply({message:"Nama, username atau email tidak valid."},400);
      if(username){
        const {data: duplicate,error: lookupError}=await service.from("profiles").select("id").eq("username",username).neq("id",id).maybeSingle();
        if(lookupError)return reply({message:"Pemeriksaan username gagal."},503);
        if(duplicate)return reply({message:"Username sudah digunakan."},409);
      }
      const result=await service.auth.admin.updateUserById(id,{email,email_confirm:true,user_metadata:{name},app_metadata:{hwp_username:username||null,hwp_name:name}});
      if(result.error)return reply({message:"Perubahan client gagal. Periksa email dan username."},400);
      return reply({message:"Client diperbarui."});
    }
    const name = typeof data.name === "string" ? data.name.trim() : "";
    const email = typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
    if (!name || name.length > 120 || !usernamePattern.test(username) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || password.length < 8 || password.length > 128)
      return reply({ message: "Lengkapi nama, username, email dan password 8–128 karakter." }, 400);
    const { data: existing, error: lookupError } = await service.from("profiles").select("id").eq("username", username).maybeSingle();
    if (lookupError) return reply({ message: "Database client belum siap." }, 503);
    if (existing) return reply({ message: "Username sudah digunakan." }, 409);
    const { data: created, error } = await service.auth.admin.createUser({
      email, password, email_confirm: true,
      user_metadata: { name },
      app_metadata: { hwp_username: username },
    });
    if (error || !created.user) return reply({ message: "Akun gagal dibuat. Periksa email, username, dan kebijakan password Supabase." }, 400);
    return reply({ id: created.user.id, name, username, email }, 201);
  } catch {
    return reply({ message: "Permintaan tidak dapat diproses." }, 500);
  }
});
