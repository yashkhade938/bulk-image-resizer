import { 
  getWebsiteUserByEmail, 
  getUserByEmail, 
  createWebsiteUser, 
  createUser, 
  createResetToken,
  inspectResetToken,
  markResetTokenUsed
} from './src/services/db.js';
import bcrypt from 'bcryptjs';

async function runRecoverySeparationTests() {
  console.log('================================================================');
  console.log('    TESTING STRICT SEPARATION OF WEBSITE VS ADMIN RECOVERY      ');
  console.log('================================================================\n');

  const ts = Date.now();
  const webEmail = `curator_${ts}@example.com`;
  const adminEmail = `admin_${ts}@ykphotoresize.in`;
  const initialPassword = 'InitialSecret2026!';
  const pwHash = await bcrypt.hash(initialPassword, 10);

  // Create website test user
  const webUser = await createWebsiteUser({
    email: webEmail,
    name: 'Curator Web User',
    password_hash: pwHash,
    status: 'active'
  });
  console.log('✓ Created website user in website_users table:', webEmail);

  // Create admin test user
  const adminUser = await createUser({
    email: adminEmail,
    name: 'Admin User Tester',
    password_hash: pwHash,
    role: 'admin',
    status: 'active'
  });
  console.log('✓ Created admin user in admin_users table:', adminEmail);

  // TEST 1: Website Forgot Password lookup separation
  console.log('\nTEST 1: Website Forgot Password Separation');
  const webLookup = await getWebsiteUserByEmail(webEmail);
  if (webLookup && webLookup.id === webUser.id) {
    console.log('  ✓ getWebsiteUserByEmail correctly finds website user');
  } else {
    throw new Error('Failed to find website user in website_users table');
  }

  const crossWebLookup = await getWebsiteUserByEmail(adminEmail);
  if (!crossWebLookup) {
    console.log('  ✓ getWebsiteUserByEmail correctly returns null for admin email (Strict Isolation)');
  } else {
    throw new Error('SECURITY VIOLATION: Admin email found in website_users lookup');
  }

  // TEST 2: Admin Forgot Password lookup separation
  console.log('\nTEST 2: Admin Forgot Password Separation');
  const adminLookup = await getUserByEmail(adminEmail);
  if (adminLookup && adminLookup.id === adminUser.id) {
    console.log('  ✓ getUserByEmail correctly finds admin user');
  } else {
    throw new Error('Failed to find admin user in admin_users table');
  }

  const crossAdminLookup = await getUserByEmail(webEmail);
  if (!crossAdminLookup) {
    console.log('  ✓ getUserByEmail correctly returns null for website email (Strict Isolation)');
  } else {
    throw new Error('SECURITY VIOLATION: Website email found in admin_users lookup');
  }

  // TEST 3: Website Reset Token Lifecycle
  console.log('\nTEST 3: Website Reset Token Lifecycle');
  const tokenHashWeb = await bcrypt.hash('sample-token-entropy-web', 10);
  const resetWeb = await createResetToken(webUser.id, tokenHashWeb);
  const inspectWeb = await inspectResetToken(resetWeb.id);
  if (inspectWeb.valid && inspectWeb.user_id === webUser.id) {
    console.log('  ✓ Website reset token generated and inspected successfully');
  } else {
    throw new Error('Website reset token inspection failed');
  }

  // TEST 4: Admin Reset Token Lifecycle
  console.log('\nTEST 4: Admin Reset Token Lifecycle');
  const tokenHashAdmin = await bcrypt.hash('sample-token-entropy-admin', 10);
  const resetAdmin = await createResetToken(adminUser.id, tokenHashAdmin);
  const inspectAdmin = await inspectResetToken(resetAdmin.id);
  if (inspectAdmin.valid && inspectAdmin.user_id === adminUser.id) {
    console.log('  ✓ Admin reset token generated and inspected successfully');
  } else {
    throw new Error('Admin reset token inspection failed');
  }

  console.log('\n================================================================');
  console.log('  ✅ ALL SEPARATION TESTS PASSED! ZERO CROSS-SYSTEM CONTAMINATION');
  console.log('================================================================\n');
}

runRecoverySeparationTests().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
