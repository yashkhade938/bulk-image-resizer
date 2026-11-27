import { 
  getSiteControls, 
  saveSiteControls, 
  createUser
} from '../backend/src/services/db.js';
import bcrypt from 'bcryptjs';

async function runSiteControlsTests() {
  console.log('================================================================');
  console.log('   TESTING EXTENDED SITE CONTROLS, WELCOME MODAL & SECURITY     ');
  console.log('================================================================\n');

  const ts = Date.now();
  const adminEmail = `ctrl_admin_${ts}@ykphotoresize.in`;
  const passwordHash = await bcrypt.hash('AdminSecret2026!', 10);

  // 1. Create Super Admin user
  const admin = await createUser({
    email: adminEmail,
    name: 'Controls Admin',
    password_hash: passwordHash,
    role: 'super_admin',
    status: 'active'
  });
  console.log('✓ Created Super Admin for testing:', adminEmail);

  // 2. Test saving Welcome Modal and Security Controls
  console.log('\nTEST 1: Saving Welcome Modal & Security Rate Limiting Controls');
  const fullPayload = {
    maintenanceMode: false,
    uploadsEnabled: true,
    supportEnabled: true,
    enablePhotoMatcher: true,
    maxFilesPerBatch: 50000,
    maxFileSizeMB: 50,
    allowedFormats: ['jpg', 'jpeg', 'png', 'webp', 'avif'],
    targetSpeed: 280,
    siteTagline: '⚡ Summer Special: Turbo Batch Image Processing Live!',
    announcementType: 'success',
    announcementLink: '/features',
    announcementCta: 'See Engine Updates →',
    homepageHeadline: 'Precision Archival Batch Resizing',
    homepageDescription: 'Engineered for high-volume museum and research workloads with zero cloud footprint.',
    siteMetaTitle: 'YK Photo Resize | Archival Batch Engine',
    enableSearchIndexing: true,
    enableWelcomeModal: true,
    welcomeModalTitle: 'Welcome to YK Photo Resize V2',
    welcomeModalBody: 'We have launched new batch capabilities and the Photo Matcher tool.',
    welcomeModalCtaLabel: 'Try Photo Matcher →',
    welcomeModalCtaLink: '/photo-matcher',
    welcomeModalFrequency: 'once_per_session',
    rateLimitPerMinute: 45,
    sessionInactivityTimeoutMinutes: 120,
    enableBotProtection: true,
    ipBlocklist: '198.51.100.22\n203.0.113.195',
    updatedAt: new Date().toISOString(),
    updatedBy: adminEmail
  };

  const saved = await saveSiteControls(fullPayload);
  console.log('✓ Saved controls payload to database');

  // 3. Verify retrieval matches updated values
  const retrieved = await getSiteControls();
  if (
    retrieved.enableWelcomeModal === true &&
    retrieved.welcomeModalTitle === 'Welcome to YK Photo Resize V2' &&
    retrieved.welcomeModalCtaLabel === 'Try Photo Matcher →' &&
    retrieved.welcomeModalCtaLink === '/photo-matcher' &&
    retrieved.rateLimitPerMinute === 45 &&
    retrieved.sessionInactivityTimeoutMinutes === 120 &&
    retrieved.ipBlocklist.includes('198.51.100.22')
  ) {
    console.log('✓ Welcome modal and security rate limit controls verified in database with 100% precision');
  } else {
    throw new Error('Database retrieval did not match welcome modal or security controls!');
  }

  // 4. Test Strict Security Preset
  console.log('\nTEST 2: Strict Security Preset Application');
  const strictPayload = {
    maintenanceMode: false,
    uploadsEnabled: true,
    supportEnabled: false,
    enablePhotoMatcher: false,
    maxFilesPerBatch: 100,
    maxFileSizeMB: 10,
    allowedFormats: ['jpg', 'png'],
    targetSpeed: 100,
    siteTagline: '🔒 High-Security Processing Mode Engaged',
    announcementType: 'warning',
    announcementLink: '/faq',
    announcementCta: 'Security Guidelines',
    homepageHeadline: 'Professional-Grade Batch Processing',
    homepageDescription: 'The digital curator for the modern visual scholar.',
    siteMetaTitle: 'YK Photo Resize | Professional-Grade Batch Processing',
    enableSearchIndexing: false,
    enableWelcomeModal: false,
    welcomeModalTitle: '',
    welcomeModalBody: '',
    welcomeModalCtaLabel: '',
    welcomeModalCtaLink: '',
    welcomeModalFrequency: 'once_per_session',
    rateLimitPerMinute: 10,
    sessionInactivityTimeoutMinutes: 15,
    enableBotProtection: true,
    ipBlocklist: '198.51.100.22',
    updatedAt: new Date().toISOString(),
    updatedBy: adminEmail
  };

  await saveSiteControls(strictPayload);
  const strictCheck = await getSiteControls();
  if (
    strictCheck.maxFilesPerBatch === 100 &&
    strictCheck.rateLimitPerMinute === 10 &&
    strictCheck.sessionInactivityTimeoutMinutes === 15 &&
    strictCheck.enablePhotoMatcher === false &&
    strictCheck.enableWelcomeModal === false
  ) {
    console.log('✓ Strict security configuration verified in database');
  } else {
    throw new Error('Failed to verify strict security controls');
  }

  // 5. Restore Normal Production Controls
  console.log('\nTEST 3: Restoring Standard Production Controls');
  const normalPayload = {
    maintenanceMode: false,
    uploadsEnabled: true,
    supportEnabled: true,
    enablePhotoMatcher: true,
    maxFilesPerBatch: 30000,
    maxFileSizeMB: 25,
    allowedFormats: ['jpg', 'jpeg', 'png', 'webp'],
    targetSpeed: 140,
    siteTagline: '',
    announcementType: 'info',
    announcementLink: '',
    announcementCta: '',
    homepageHeadline: 'Professional-Grade Batch Processing',
    homepageDescription: 'The digital curator for the modern visual scholar. Experience precision resizing engineered for premium editorial standards, preserving absolute fidelity at scale.',
    siteMetaTitle: 'YK Photo Resize | Professional-Grade Batch Processing',
    enableSearchIndexing: true,
    enableWelcomeModal: false,
    welcomeModalTitle: "What's New in YK Photo Resize",
    welcomeModalBody: 'Experience precision batch photo resizing engineered for archival standards.',
    welcomeModalCtaLabel: 'Explore Workstation →',
    welcomeModalCtaLink: '/workspace',
    welcomeModalFrequency: 'once_per_session',
    rateLimitPerMinute: 30,
    sessionInactivityTimeoutMinutes: 60,
    enableBotProtection: true,
    ipBlocklist: '',
    updatedAt: new Date().toISOString(),
    updatedBy: adminEmail
  };

  const restored = await saveSiteControls(normalPayload);
  const finalCheck = await getSiteControls();
  if (
    finalCheck.maintenanceMode === false &&
    finalCheck.uploadsEnabled === true &&
    finalCheck.maxFilesPerBatch === 30000 &&
    finalCheck.enablePhotoMatcher === true &&
    finalCheck.rateLimitPerMinute === 30
  ) {
    console.log('✓ Standard production controls restored successfully');
  } else {
    throw new Error('Failed to restore normal operational site controls');
  }

  console.log('\n================================================================');
  console.log('   ✅ ALL EXTENDED SITE CONTROLS TESTS PASSED WITH ZERO ERRORS!  ');
  console.log('================================================================\n');
}

runSiteControlsTests().catch((err) => {
  console.error('❌ Site controls test failed:', err);
  process.exit(1);
});
