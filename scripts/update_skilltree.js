const fs = require('fs');
const path = require('path');

const ASSETS_DEST = path.join(__dirname, '..', 'data', 'assets');
const RAW_DATA_FILE = path.join(__dirname, '..', 'data', 'poe2_skilltree_data.json');
const MAPPING_FILE = path.join(__dirname, '..', 'data', 'passive_mapping.json');
const ASCENDANCIES_FILE = path.join(__dirname, '..', 'data', 'ascendancies.json');

const DATA_URL = 'https://raw.githubusercontent.com/grindinggear/poe2-skilltree-export/master/data.json';
const ASSETS_API_URL = 'https://api.github.com/repos/grindinggear/poe2-skilltree-export/contents/assets';

async function updateSkillTree() {
    console.log('Downloading poe2 skill tree data directly from repository...');

    try {
        // 1. Fetch data.json
        console.log('Fetching data.json...');
        const resData = await fetch(DATA_URL, { headers: { 'User-Agent': 'poe2-build-planner' } });
        if (!resData.ok) throw new Error(`Failed to fetch data.json: HTTP ${resData.status}`);

        const rawData = await resData.text();
        const data = JSON.parse(rawData);

        // 2. Fetch assets list and download them
        console.log('Fetching assets list...');
        const resAssets = await fetch(ASSETS_API_URL, { headers: { 'User-Agent': 'poe2-build-planner' } });
        if (!resAssets.ok) throw new Error(`Failed to fetch assets list: HTTP ${resAssets.status}`);

        const assetsList = await resAssets.json();
        if (!Array.isArray(assetsList)) {
            throw new Error('Unexpected GitHub API response for assets list');
        }

        if (!fs.existsSync(ASSETS_DEST)) {
            fs.mkdirSync(ASSETS_DEST, { recursive: true });
        }

        const expectedFiles = new Set(
            assetsList.filter(a => a.type === 'file' && a.download_url).map(a => a.name)
        );

        // Remove stale files from data/assets/ not present upstream
        let removedCount = 0;
        for (const existingFile of fs.readdirSync(ASSETS_DEST)) {
            if (!expectedFiles.has(existingFile)) {
                fs.unlinkSync(path.join(ASSETS_DEST, existingFile));
                removedCount++;
            }
        }
        if (removedCount > 0) {
            console.log(`Removed ${removedCount} stale asset file(s) from data/assets/`);
        }

        console.log(`Downloading ${expectedFiles.size} assets...`);
        let downloadedCount = 0;
        const failedAssets = [];

        const fileAssets = assetsList.filter(a => a.type === 'file' && a.download_url);
        const chunkSize = 10;
        for (let i = 0; i < fileAssets.length; i += chunkSize) {
            const chunk = fileAssets.slice(i, i + chunkSize);
            await Promise.all(chunk.map(async (asset) => {
                const targetPath = path.join(ASSETS_DEST, asset.name);
                try {
                    const assetRes = await fetch(asset.download_url, { headers: { 'User-Agent': 'poe2-build-planner' } });
                    if (!assetRes.ok) {
                        throw new Error(`HTTP ${assetRes.status}`);
                    }
                    const buffer = Buffer.from(await assetRes.arrayBuffer());
                    fs.writeFileSync(targetPath, buffer);
                    downloadedCount++;
                } catch (err) {
                    failedAssets.push(`${asset.name}: ${err.message}`);
                }
            }));
            process.stdout.write(`\rProgress: ${Math.min(i + chunkSize, fileAssets.length)} / ${fileAssets.length}`);
        }
        console.log(`\nSuccessfully downloaded ${downloadedCount}/${fileAssets.length} assets to data/assets/`);
        if (failedAssets.length > 0) {
            console.error('Failed assets:\n  ' + failedAssets.join('\n  '));
            process.exitCode = 1;
        }

        // 3. Process data.json and save files
        console.log('Processing JSON...');
        fs.writeFileSync(RAW_DATA_FILE, JSON.stringify(data, null, 2));
        console.log(`Saved full skill tree data to ${RAW_DATA_FILE}`);

        // Extract mapping
        const mapping = {};
        let count = 0;
        for (const key in data.nodes) {
            const n = data.nodes[key];
            if (n && n.skill !== undefined && n.id) {
                mapping[n.skill.toString()] = n.id;
                count++;
            }
        }

        fs.writeFileSync(MAPPING_FILE, JSON.stringify(mapping, null, 2));
        console.log(`Saved ${count} passive mappings to ${MAPPING_FILE}`);

        // Extract Ascendancies
        const ascendanciesList = [];
        if (Array.isArray(data.classes)) {
            data.classes.forEach(cls => {
                if (!cls || !cls.name) return;
                ascendanciesList.push({
                    id: cls.name,
                    name: `${cls.name} (General)`
                });

                if (Array.isArray(cls.ascendancies)) {
                    cls.ascendancies.forEach(asc => {
                        if (asc && asc.id && asc.name) {
                            ascendanciesList.push({
                                id: asc.id,
                                name: `${cls.name} (${asc.name})`
                            });
                        }
                    });
                }
            });
        }

        fs.writeFileSync(ASCENDANCIES_FILE, JSON.stringify(ascendanciesList, null, 2));
        console.log(`Saved ${ascendanciesList.length} ascendancies to ${ASCENDANCIES_FILE}`);
    } catch (e) {
        console.error('Error during update:', e.message);
        process.exitCode = 1;
    }
}

updateSkillTree();
