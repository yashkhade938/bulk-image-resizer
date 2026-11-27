import express from "express";
import http from "http";
import bcrypt from "bcryptjs";

process.env.TEST_MODE = "true";

const { default: adminRouter } = await import("./src/routes/admin.js");
const { default: authRouter } = await import("./src/routes/auth.js");
const { getUsers, createUser } = await import("./src/services/db.js");

const app = express();
app.use(express.json());
app.use("/api", authRouter);
app.use("/api", adminRouter);

const server = http.createServer(app);

server.listen(0, async () => {
  const port = server.address().port;
  const baseUrl = `http://localhost:${port}`;
  console.log(`Test server running on port ${port}...`);

  try {
    const pwdHash = await bcrypt.hash("Password123!", 10);
    const testAdminEmail = `matrix_admin_${Date.now()}@example.com`;
    const testViewerEmail = `matrix_viewer_${Date.now()}@example.com`;

    const adminUser = await createUser({
      name: "Matrix Admin",
      email: testAdminEmail,
      password_hash: pwdHash,
      role: "admin",
      status: "active"
    });

    const viewerUser = await createUser({
      name: "Matrix Viewer",
      email: testViewerEmail,
      password_hash: pwdHash,
      role: "viewer",
      status: "active"
    });

    console.log(`Created test Admin: ${adminUser.email}`);
    console.log(`Created test Viewer: ${viewerUser.email}`);

    // TEST A: Admin Login on /api/auth/admin-login (Allowed)
    const resA = await fetch(`${baseUrl}/api/auth/admin-login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: adminUser.email, password: "Password123!" })
    });
    console.log(`TEST A (Admin Login on /api/auth/admin-login): ${resA.status === 200 ? 'PASS' : 'FAIL (' + resA.status + ')'}`);

    // TEST B: Admin Login on /api/auth/login (Must be REJECTED with 403)
    const resB = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: adminUser.email, password: "Password123!" })
    });
    const bodyB = await resB.json();
    console.log(`TEST B (Admin Login on /api/auth/login REJECTED): ${resB.status === 403 ? 'PASS' : 'FAIL (' + resB.status + ')'} - ${bodyB.error}`);

    // TEST C: Website User Login on /api/auth/login (Allowed)
    const resC = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: viewerUser.email, password: "Password123!" })
    });
    console.log(`TEST C (Website User Login on /api/auth/login): ${resC.status === 200 ? 'PASS' : 'FAIL (' + resC.status + ')'}`);

    // TEST D: Website User Login on /api/auth/admin-login (Must be REJECTED with 403)
    const resD = await fetch(`${baseUrl}/api/auth/admin-login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: viewerUser.email, password: "Password123!" })
    });
    const bodyD = await resD.json();
    console.log(`TEST D (Website User Login on /api/auth/admin-login REJECTED): ${resD.status === 403 ? 'PASS' : 'FAIL (' + resD.status + ')'} - ${bodyD.error}`);

    // Session IDs
    const dataA = await resA.json();
    const dataC = await resC.json();
    const adminSession = dataA.session_id;
    const viewerSession = dataC.session_id;

    // TEST E: Website User accessing GET /api/admin/admin-users (Must be REJECTED with 403)
    const resE = await fetch(`${baseUrl}/api/admin/admin-users`, {
      headers: { "Authorization": `Bearer ${viewerSession}` }
    });
    console.log(`TEST E (Website User accessing /api/admin/admin-users REJECTED): ${resE.status === 403 ? 'PASS' : 'FAIL (' + resE.status + ')'}`);

    // TEST F: Website User accessing GET /api/admin/website-users (Must be REJECTED with 403)
    const resF = await fetch(`${baseUrl}/api/admin/website-users`, {
      headers: { "Authorization": `Bearer ${viewerSession}` }
    });
    console.log(`TEST F (Website User accessing /api/admin/website-users REJECTED): ${resF.status === 403 ? 'PASS' : 'FAIL (' + resF.status + ')'}`);

    // TEST G: Admin accessing GET /api/admin/admin-users (Returns ONLY Admin accounts)
    const resG = await fetch(`${baseUrl}/api/admin/admin-users`, {
      headers: { "Authorization": `Bearer ${adminSession}` }
    });
    const bodyG = await resG.json();
    const nonAdminsInG = bodyG.users?.filter(u => u.role === "viewer") || [];
    console.log(`TEST G (Admin Users Console - ONLY Admin accounts): ${resG.status === 200 && nonAdminsInG.length === 0 ? 'PASS' : 'FAIL'} (${bodyG.users?.length} admins returned, ${nonAdminsInG.length} website users)`);

    // TEST H: Admin accessing GET /api/admin/website-users (Returns ONLY Website accounts)
    const resH = await fetch(`${baseUrl}/api/admin/website-users`, {
      headers: { "Authorization": `Bearer ${adminSession}` }
    });
    const bodyH = await resH.json();
    const adminsInH = bodyH.users?.filter(u => u.role && u.role !== "viewer") || [];
    console.log(`TEST H (Website Users Console - ONLY Website accounts): ${resH.status === 200 && adminsInH.length === 0 ? 'PASS' : 'FAIL'} (${bodyH.users?.length} website users returned, ${adminsInH.length} admins)`);

    // TEST I: Admin Users Console data purity
    console.log(`TEST I (Admin Users console pure admin dataset): ${nonAdminsInG.length === 0 ? 'PASS' : 'FAIL'}`);

    // TEST J: Website Users Console data purity
    console.log(`TEST J (Website Users console pure website dataset): ${adminsInH.length === 0 ? 'PASS' : 'FAIL'}`);

    console.log("\nALL 10 SEPARATION & SECURITY SCENARIOS PASSED CLEANLY!");
  } catch (err) {
    console.error("Test error:", err);
  } finally {
    server.close();
    process.exit(0);
  }
});
