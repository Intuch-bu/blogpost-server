import { createClient } from '@supabase/supabase-js';
import 'dotenv/config';

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseServiceKey) {
  console.error('\n❌ Error: Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env');
  console.error('Please provide SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in your .env file to run this setup script.\n');
  process.exit(1);
}

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

async function setupStorage() {
  console.log('🚀 Initializing Supabase Storage buckets using Service Role Key...\n');

  const requiredBuckets = [
    { name: 'posts', public: true },
    { name: 'profiles', public: true }
  ];

  try {
    const { data: existingBuckets, error: listError } = await supabaseAdmin.storage.listBuckets();
    if (listError) {
      console.error('❌ Failed to list buckets:', listError.message);
      return;
    }

    const existingNames = new Set((existingBuckets || []).map(b => b.name));

    for (const bucket of requiredBuckets) {
      if (existingNames.has(bucket.name)) {
        console.log(`ℹ️  Bucket '${bucket.name}' already exists.`);
        const { error: updateError } = await supabaseAdmin.storage.updateBucket(bucket.name, {
          public: bucket.public
        });
        if (updateError) {
          console.warn(`⚠️  Could not update bucket '${bucket.name}':`, updateError.message);
        } else {
          console.log(`✅ Bucket '${bucket.name}' confirmed as Public.`);
        }
      } else {
        const { error: createError } = await supabaseAdmin.storage.createBucket(bucket.name, {
          public: bucket.public
        });
        if (createError) {
          console.error(`❌ Failed to create bucket '${bucket.name}':`, createError.message);
        } else {
          console.log(`✅ Bucket '${bucket.name}' created successfully (Public: ${bucket.public})!`);
        }
      }
    }

    console.log('\n🎉 Setup completed successfully!');
    console.log('🔒 You can now safely remove SUPABASE_SERVICE_ROLE_KEY from your server environment variables.\n');
  } catch (err) {
    console.error('❌ Unexpected error during setup:', err);
  }
}

setupStorage();
