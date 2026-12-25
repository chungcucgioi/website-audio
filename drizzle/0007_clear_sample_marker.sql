-- Uploaded audio replaces the original demo material, so remove the obsolete label.
UPDATE stories SET demo=0 WHERE demo=1 AND EXISTS (
 SELECT 1 FROM episodes e WHERE e.story_id=stories.id AND e.object_key LIKE 'audio/%'
);
