import { sql } from 'drizzle-orm';
import { sqliteTable, text, integer, real, primaryKey, foreignKey, uniqueIndex, index } from 'drizzle-orm/sqlite-core';
export const users = sqliteTable('users', {attention:integer('attention').notNull().default(0),archivedAt:integer('archived_at'),id:text('id').primaryKey(),username:text('username').notNull().unique(),email:text('email').unique(),password:text('password').notNull(),role:text('role').notNull().default('user'),allAccess:integer('all_access').notNull().default(0),googleSub:text('google_sub').unique(),passwordSet:integer('password_set').notNull().default(1),fullName:text('full_name').notNull().default(''),phone:text('phone').notNull().default(''),avatarUrl:text('avatar_url'),avatarKey:text('avatar_key'),updated:integer('updated').notNull().default(0),created:integer('created').notNull()},t=>[uniqueIndex('single_owner').on(t.role).where(sql`${t.role} = 'admin'`)]);
export const sessions = sqliteTable('sessions',{
 deviceId:text('device_id'),device:text('device'),ip:text('ip'),
 started:integer('started').notNull().default(0),active:integer('active').notNull().default(0),
 assurance:integer('assurance').notNull().default(0),exportUntil:integer('export_until').notNull().default(0),
 id:text('id').primaryKey(),userId:text('user_id').notNull().references(()=>users.id,{onDelete:'cascade'}),expires:integer('expires').notNull()},t=>[index('sessions_expiry').on(t.expires)]);
export const stories=sqliteTable('stories',{
 viewCount:integer('view_count').notNull().default(0),
 originalTitle:text('original_title'), youtubeTitle:text('youtube_title'), recommended:integer('recommended').notNull().default(0),
 status:text('status').notNull().default('ongoing'), writer:text('writer'), narrator:text('narrator'), synopsis:text('synopsis'),
 sampleKey:text('sample_key'),sampleDuration:real('sample_duration'),id:text('id').primaryKey(),title:text('title').notNull(),author:text('author').notNull(),description:text('description').notNull(),genre:text('genre').notNull(),color:text('color').notNull(),art:integer('art').notNull().default(0),demo:integer('demo').notNull().default(0),archived:integer('archived').notNull().default(0),coverKey:text('cover_key'),coverUrl:text('cover_url'),visibility:text('visibility').notNull().default('public'),realms:text('realms').notNull().default(''),episodeSort:text('episode_sort').notNull().default('number'),updated:integer('updated').notNull().default(0),created:integer('created').notNull()},t=>[index('stories_catalog').on(t.archived,t.visibility,t.created)]);
export const episodes=sqliteTable('episodes',{
 audioActivity:integer('audio_activity').notNull().default(0),
 onYoutube:integer('on_youtube').notNull().default(0),published:integer('published').notNull().default(1),vip:integer('vip').notNull().default(0),id:text('id').primaryKey(),storyId:text('story_id').notNull().references(()=>stories.id,{onDelete:'cascade'}),title:text('title').notNull(),number:integer('number').notNull(),objectKey:text('object_key').notNull(),isPublic:integer('is_public').notNull().default(0),deleted:integer('deleted').notNull().default(0),manualOrder:integer('manual_order').notNull().default(0),integrityVerified:integer('integrity_verified').notNull().default(0),mediaVersion:integer('media_version').notNull().default(1),segments:text('segments').notNull().default('[]'),updated:integer('updated').notNull().default(0),duration:real('duration').notNull().default(0),bytes:integer('bytes').notNull(),mime:text('mime').notNull(),created:integer('created').notNull()},t=>[uniqueIndex('story_number').on(t.storyId,t.number).where(sql`${t.deleted} = 0`),index('episodes_story_created').on(t.storyId,t.created),index('episodes_story_manual').on(t.storyId,t.manualOrder)]);
export const grants=sqliteTable('grants',{id:text('id').primaryKey(),userId:text('user_id').notNull().references(()=>users.id,{onDelete:'cascade'}),storyId:text('story_id').notNull().references(()=>stories.id,{onDelete:'cascade'}),episodeId:text('episode_id').references(()=>episodes.id,{onDelete:'cascade'})},t=>[index('grants_lookup').on(t.userId,t.storyId,t.episodeId)]);
export const progress=sqliteTable('progress',{playbackEpoch:integer('playback_epoch').notNull().default(0),sequence:integer('sequence').notNull().default(0),userId:text('user_id').notNull().references(()=>users.id,{onDelete:'cascade'}),episodeId:text('episode_id').notNull().references(()=>episodes.id,{onDelete:'cascade'}),position:real('position').notNull(),duration:real('duration').notNull(),updated:integer('updated').notNull()},t=>[primaryKey({columns:[t.userId,t.episodeId]}),index('progress_recent').on(t.userId,t.updated)]);
export const favorites=sqliteTable('favorites',{created:integer('created').notNull().default(0),userId:text('user_id').notNull().references(()=>users.id,{onDelete:'cascade'}),storyId:text('story_id').notNull().references(()=>stories.id,{onDelete:'cascade'})},t=>[primaryKey({columns:[t.userId,t.storyId]})]);
export const attempts=sqliteTable('attempts',{id:text('id').primaryKey(),count:integer('count').notNull(),window:integer('window').notNull()},t=>[index('attempts_window').on(t.window)]);
export const storyViewDays=sqliteTable('story_view_days',{
 day:integer('day').notNull(),storyId:text('story_id').notNull().references(()=>stories.id,{onDelete:'cascade'}),
 views:integer('views').notNull().default(0)
},t=>[primaryKey({columns:[t.day,t.storyId]}),index('story_views_by_story').on(t.storyId)]);
export const viewWindows=sqliteTable('story_view_windows',{
 storyId:text('story_id').notNull().references(()=>stories.id,{onDelete:'cascade'}),
 viewer:text('viewer').notNull(),seen:integer('seen').notNull()
},t=>[primaryKey({columns:[t.storyId,t.viewer]}),index('view_window_time').on(t.seen)]);
export const uploads=sqliteTable('uploads',{id:text('id').primaryKey(),storyId:text('story_id').notNull().references(()=>stories.id,{onDelete:'cascade'}),title:text('title').notNull(),number:integer('number').notNull(),objectKey:text('object_key').notNull(),uploadId:text('upload_id').notNull(),mime:text('mime').notNull(),size:integer('size').notNull(),fingerprint:text('fingerprint'),replaceEpisodeId:text('replace_episode_id'),replaceUpdated:integer('replace_updated'),replaceVersion:integer('replace_version'),completedEpisodeId:text('completed_episode_id'),duration:real('duration').notNull().default(0),created:integer('created').notNull()},t=>[uniqueIndex('active_upload_number').on(t.storyId,t.number).where(sql`${t.completedEpisodeId} IS NULL`)]);

export const genres=sqliteTable('genres',{key:text('key').primaryKey(),name:text('name').notNull()});

export const appMeta=sqliteTable('app_meta',{key:text('key').primaryKey(),value:integer('value').notNull()});
export const uploadParts=sqliteTable('upload_parts',{uploadId:text('upload_id').notNull().references(()=>uploads.id,{onDelete:'cascade'}),partNumber:integer('part_number').notNull(),etag:text('etag').notNull(),sha256:text('sha256'),verified:integer('verified').notNull().default(0)},t=>[primaryKey({columns:[t.uploadId,t.partNumber]})]);
export const comments=sqliteTable('comments',{id:text('id').primaryKey(),storyId:text('story_id').notNull().references(()=>stories.id,{onDelete:'cascade'}),userId:text('user_id').notNull().references(()=>users.id,{onDelete:'cascade'}),body:text('body').notNull(),deleted:integer('deleted').notNull().default(0),created:integer('created').notNull(),updated:integer('updated').notNull()},t=>[index('comments_story_created').on(t.storyId,t.created),index('comments_user_created').on(t.userId,t.created)]);

export const storyViewers=sqliteTable('story_viewers',{storyId:text('story_id').notNull().references(()=>stories.id,{onDelete:'cascade'}),userId:text('user_id').notNull().references(()=>users.id,{onDelete:'cascade'}),created:integer('created').notNull()},t=>[primaryKey({columns:[t.storyId,t.userId]}),index('viewers_user_story').on(t.userId,t.storyId)]);
export const storyEvents=sqliteTable('story_events',{id:text('id').primaryKey(),storyId:text('story_id').notNull().references(()=>stories.id,{onDelete:'cascade'}),episodeId:text('episode_id').references(()=>episodes.id,{onDelete:'set null'}),kind:text('kind').notNull(),title:text('title').notNull(),dedupe:text('dedupe').notNull().unique(),created:integer('created').notNull()},t=>[index('events_story_created').on(t.storyId,t.created)]);
export const notificationReads=sqliteTable('notification_reads',{userId:text('user_id').notNull().references(()=>users.id,{onDelete:'cascade'}),eventId:text('event_id').notNull().references(()=>storyEvents.id,{onDelete:'cascade'}),created:integer('created').notNull()},t=>[primaryKey({columns:[t.userId,t.eventId]})]);
export const appSettings=sqliteTable('app_settings',{key:text('key').primaryKey(),value:text('value').notNull()});
export const googleChallenges=sqliteTable('google_challenges',{id:text('id').primaryKey(),nonce:text('nonce').notNull(),purpose:text('purpose').notNull(),userId:text('user_id').references(()=>users.id,{onDelete:'cascade'}),expires:integer('expires').notNull()},t=>[index('google_challenge_expiry').on(t.expires)]);

export const adminAliases=sqliteTable('admin_aliases',{adminId:text('admin_id').notNull().references(()=>users.id,{onDelete:'cascade'}),userId:text('user_id').notNull().references(()=>users.id,{onDelete:'cascade'}),alias:text('alias').notNull(),updated:integer('updated').notNull()},t=>[primaryKey({columns:[t.adminId,t.userId]})]);
export const passwordResets=sqliteTable('password_resets',{id:text('id').primaryKey(),userId:text('user_id').notNull().references(()=>users.id,{onDelete:'cascade'}),email:text('email').notNull(),credentialTag:text('credential_tag').notNull(),expires:integer('expires').notNull(),created:integer('created').notNull()},t=>[index('resets_user').on(t.userId),index('resets_expiry').on(t.expires)]);

export const driveFiles=sqliteTable('drive_files',{storyId:text('story_id').notNull().references(()=>stories.id,{onDelete:'cascade'}),fileId:text('file_id').notNull(),episodeId:text('episode_id').notNull().references(()=>episodes.id,{onDelete:'cascade'}),checksum:text('checksum').notNull(),modified:text('modified').notNull(),size:integer('size').notNull()},t=>[primaryKey({columns:[t.storyId,t.fileId]})]);
export const listeningPresence=sqliteTable('listening_presence',{userId:text('user_id').notNull().references(()=>users.id,{onDelete:'cascade'}),device:text('device').notNull(),episodeId:text('episode_id').notNull().references(()=>episodes.id,{onDelete:'cascade'}),playing:integer('playing').notNull(),position:real('position').notNull(),updated:integer('updated').notNull()},t=>[primaryKey({columns:[t.userId,t.device]}),index('presence_recent').on(t.updated)]);

export const chapters=sqliteTable('chapters',{id:text('id').primaryKey(),storyId:text('story_id').notNull().references(()=>stories.id,{onDelete:'cascade'}),title:text('title').notNull(),number:integer('number').notNull(),objectKey:text('object_key').notNull(),bytes:integer('bytes').notNull(),searchKey:text('search_key').notNull(),deleted:integer('deleted').notNull().default(0),created:integer('created').notNull()},t=>[uniqueIndex('chapters_story_number').on(t.storyId,t.number).where(sql`${t.deleted} = 0`)]);

export const chapterUploads=sqliteTable('chapter_uploads',{id:text('id').primaryKey(),storyId:text('story_id').notNull().references(()=>stories.id,{onDelete:'cascade'}),title:text('title').notNull(),number:integer('number').notNull(),objectKey:text('object_key').notNull(),uploadId:text('upload_id').notNull(),size:integer('size').notNull(),fingerprint:text('fingerprint').notNull(),completedChapterId:text('completed_chapter_id'),replaceChapterId:text('replace_chapter_id'),replaceObjectKey:text('replace_object_key'),created:integer('created').notNull()},t=>[uniqueIndex('active_chapter_upload_number').on(t.storyId,t.number).where(sql`${t.completedChapterId} IS NULL`)]);
export const chapterUploadParts=sqliteTable('chapter_upload_parts',{uploadId:text('upload_id').notNull().references(()=>chapterUploads.id,{onDelete:'cascade'}),partNumber:integer('part_number').notNull(),etag:text('etag').notNull(),sha256:text('sha256').notNull(),bytes:integer('bytes').notNull(),nonblank:integer('nonblank').notNull(),prefix:text('prefix').notNull(),suffix:text('suffix').notNull()},t=>[primaryKey({columns:[t.uploadId,t.partNumber]})]);

export const playbackOwnership=sqliteTable('playback_ownership',{userId:text('user_id').primaryKey().references(()=>users.id,{onDelete:'cascade'}),token:text('token').notNull(),epoch:integer('epoch').notNull(),sequence:integer('sequence').notNull().default(0),updated:integer('updated').notNull()});
export const readingProgress=sqliteTable('reading_progress',{userId:text('user_id').notNull().references(()=>users.id,{onDelete:'cascade'}),chapterId:text('chapter_id').notNull().references(()=>chapters.id,{onDelete:'cascade'}),page:integer('page').notNull(),bookmark:text('bookmark'),revision:integer('revision').notNull(),updated:integer('updated').notNull()},t=>[primaryKey({columns:[t.userId,t.chapterId]})]);

// Immutable terms. VIP covers published, individually opted-in episodes of public stories.
export const planVersions=sqliteTable('plan_versions',{
 version:text('version').primaryKey(),name:text('name').notNull(),days:integer('days').notNull(),
 price:integer('price').notNull(),scope:text('scope').notNull(),created:integer('created').notNull()
});
export const orders=sqliteTable('orders',{
 id:text('id').primaryKey(),user:text('user_id').notNull(),intent:text('intent').notNull(),
 version:text('version').notNull().references(()=>planVersions.version),amount:integer('amount').notNull(),
 currency:text('currency').notNull(),merchant:text('merchant').notNull(),environment:text('environment').notNull(),
 episode:text('episode_id'),story:text('story_id'),label:text('label'),
 created:integer('created').notNull(),expires:integer('expires').notNull(),checked:integer('checked').notNull().default(0),
 state:text('state').notNull().default('pending'),reason:text('reason'),reference:text('reference'),paidAt:integer('paid_at')
},t=>[uniqueIndex('order_intent').on(t.user,t.intent),
 uniqueIndex('one_pending_vip').on(t.user,t.environment).where(sql`${t.state}='pending'`),
 index('order_queue').on(t.state,t.checked)]);
export const paymentEvents=sqliteTable('payment_events',{
 id:text('id').primaryKey(),invoice:text('invoice').notNull(),kind:text('kind').notNull(),transaction:text('txn'),
 received:integer('received').notNull(),amount:text('amount'),result:text('result').notNull(),reference:text('reference'),resolved:integer('resolved')
});
export const payments=sqliteTable('payments',{
 txn:text('txn').primaryKey(),invoice:text('invoice').notNull(),amount:integer('amount').notNull(),
 paidAt:integer('paid_at').notNull(),reference:text('reference').notNull()
});
export const periods=sqliteTable('membership_periods',{
 invoice:text('invoice').primaryKey(),user:text('user_id').notNull(),source:text('source').notNull(),
 start:integer('start').notNull(),end:integer('end').notNull(),revoked:integer('revoked'),manualTier:integer('manual_tier')
},t=>[index('membership_user').on(t.user,t.end)]);
export const supportCases=sqliteTable('support_cases',{
 id:text('id').primaryKey(),user:text('user_id'),invoice:text('invoice'),episode:text('episode_id'),story:text('story_id'),
 position:integer('position'),device:text('device'),body:text('body').notNull(),created:integer('created').notNull(),
 resolution:text('resolution'),resolved:integer('resolved')
});
export const auditLog=sqliteTable('audit_log',{
 id:text('id').primaryKey(),actor:text('actor').notNull(),target:text('target').notNull(),
 previous:text('previous'),action:text('action').notNull(),reason:text('reason').notNull(),created:integer('created').notNull()
});
export const accountRecovery=sqliteTable('account_recovery',{
 user:text('user_id').primaryKey().references(()=>users.id,{onDelete:'cascade'}),digest:text('digest').notNull().unique()
});
export const listenMetrics=sqliteTable('listen_metrics',{
 day:text('day').notNull(),kind:text('kind').notNull(),environment:text('environment').notNull(),total:integer('total').notNull()
},t=>[primaryKey({columns:[t.day,t.kind,t.environment]})]);

export const storyRatings=sqliteTable('story_ratings',{
 storyId:text('story_id').notNull().references(()=>stories.id,{onDelete:'cascade'}),
 userId:text('user_id').notNull().references(()=>users.id,{onDelete:'cascade'}),
 stars:integer('stars').notNull(),updated:integer('updated').notNull()
},t=>[primaryKey({columns:[t.storyId,t.userId]})]);

// The only administrator is the site owner. Sign-in challenges never carry a session token.
export const ownerKeys=sqliteTable('owner_keys',{
 id:text('id').primaryKey(),userId:text('user_id').notNull().references(()=>users.id,{onDelete:'cascade'}),
 rp:text('rp').notNull(),publicKey:text('public_key').notNull(),counter:integer('counter').notNull(),
 label:text('label').notNull(),created:integer('created').notNull(),used:integer('used').notNull()
});
export const ownerChallenges=sqliteTable('owner_challenges',{
 id:text('id').primaryKey(),userId:text('user_id').notNull().references(()=>users.id,{onDelete:'cascade'}),
 purpose:text('purpose').notNull(),scope:text('scope').notNull(),origin:text('origin').notNull(),
 challenge:text('challenge').notNull(),payload:text('payload').notNull(),expires:integer('expires').notNull()
},t=>[index('owner_challenge_expiry').on(t.expires)]);
export const ownerCodes=sqliteTable('owner_codes',{
 digest:text('digest').primaryKey(),userId:text('user_id').notNull().references(()=>users.id,{onDelete:'cascade'})
});
export const ownerEvents=sqliteTable('owner_events',{
 id:text('id').primaryKey(),userId:text('user_id').notNull().references(()=>users.id,{onDelete:'cascade'}),
 label:text('label').notNull(),device:text('device').notNull(),ip:text('ip').notNull(),created:integer('created').notNull()
},t=>[index('owner_events_recent').on(t.userId,t.created)]);

export const publicationRecipients=sqliteTable('publication_recipients',{
 userId:text('user_id').notNull(),storyId:text('story_id').notNull(),
 eventId:text('event_id').notNull().references(()=>storyEvents.id,{onDelete:'cascade'})
},t=>[
 primaryKey({columns:[t.userId,t.eventId]}),
 foreignKey({columns:[t.userId,t.storyId],foreignColumns:[favorites.userId,favorites.storyId]}).onDelete('cascade'),
 index('publication_event').on(t.eventId)
]);
