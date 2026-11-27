import bcrypt from "bcryptjs";
import { getUserByEmail, createUser } from "../src/services/db.js";

async function main() {
  const args = process.argv.slice(2);
  let name = "Super Admin";
  let email = "admin@ykphotoresize.in";
  let password = "SuperAdminPassword123!";

  for (const arg of args) {
    if (arg.startsWith("--name=")) name = arg.split("=")[1];
    if (arg.startsWith("--email=")) email = arg.split("=")[1];
    if (arg.startsWith("--password=")) password = arg.split("=")[1];
  }

  email = email.trim().toLowerCase();

  const existing = await getUserByEmail(email);
  if (existing) {
    console.log(`[RBAC CLI Setup] User ${email} already exists in database.`);
    if (existing.role !== "super_admin") {
      console.log(`[RBAC CLI Setup] Upgrading ${email} role to super_admin...`);
      existing.role = "super_admin";
      existing.status = "active";
      console.log(`[RBAC CLI Setup] ${email} is now a Super Admin.`);
    } else {
      console.log(`[RBAC CLI Setup] ${email} is already a Super Admin.`);
    }
    process.exit(0);
  }

  console.log(`[RBAC CLI Setup] Creating Super Admin account for ${email}...`);
  const password_hash = await bcrypt.hash(password, 10);

  const superAdmin = await createUser({
    name,
    email,
    password_hash,
    role: "super_admin",
    status: "active"
  });

  console.log("====================================================");
  console.log("SUCCESS: Created Initial Super Admin Account!");
  console.log(`ID:       ${superAdmin.id}`);
  console.log(`Name:     ${superAdmin.name}`);
  console.log(`Email:    ${superAdmin.email}`);
  console.log(`Password: ${password}`);
  console.log(`Role:     ${superAdmin.role}`);
  console.log("====================================================");
  process.exit(0);
}

main().catch((err) => {
  console.error("CLI Setup Error:", err);
  process.exit(1);
});
