ALTER TABLE poe2builder_public_builds ADD COLUMN game_version TEXT DEFAULT '';
ALTER TABLE poe2builder_public_builds ADD COLUMN source TEXT DEFAULT 'pobarchives';
UPDATE poe2builder_public_builds
SET game_version = '0.5', source = 'pobarchives'
WHERE (game_version IS NULL OR game_version = '');
