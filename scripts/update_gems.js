const fs = require('fs');
const path = require('path');

const GEMS_URL = 'https://raw.githubusercontent.com/repoe-fork/poe2/master/data/skill_gems.json';
const SKILLS_URL = 'https://raw.githubusercontent.com/repoe-fork/poe2/master/data/skills.json';

const SKILL_GEMS_FILE = path.join(__dirname, '..', 'data', 'skill_gems.json');
const SUPPORT_GEMS_FILE = path.join(__dirname, '..', 'data', 'support_gems.json');
const SPIRIT_GEMS_FILE = path.join(__dirname, '..', 'data', 'spirit_gems.json');

function scoreGemCandidate(gem, expectedPrefix) {
    const id = gem.base_item?.id || '';
    const releaseState = gem.base_item?.release_state;
    let score = 0;
    if (releaseState === 'released') score += 100;
    if (id.includes(expectedPrefix)) score += 20;
    if (!id.includes('Unique') && !id.includes('Default') && !id.includes('Royale')) score += 10;
    return score;
}

async function updateGems() {
    console.log('Downloading latest poe2 gems data from repoe-fork...');
    try {
        const [gemsResponse, skillsResponse] = await Promise.all([
            fetch(GEMS_URL, { headers: { 'User-Agent': 'poe2-build-planner' } }),
            fetch(SKILLS_URL, { headers: { 'User-Agent': 'poe2-build-planner' } })
        ]);

        if (!gemsResponse.ok) throw new Error(`Failed to download gems: HTTP ${gemsResponse.status}`);
        if (!skillsResponse.ok) throw new Error(`Failed to download skills: HTTP ${skillsResponse.status}`);

        console.log('Download complete. Parsing JSON...');
        const rawGems = await gemsResponse.json();
        const rawSkills = await skillsResponse.json();

        const skillGemsMap = new Map();
        const supportGemsMap = new Map();
        const spiritGems = [];

        Object.values(rawGems).forEach(gem => {
            if (!gem.base_item || !gem.base_item.display_name) return;

            const name = gem.base_item.display_name;
            if (name.includes('[DNT') || name.includes('UNUSED')) {
                return;
            }

            let skillData = null;
            if (gem.grants_skills && gem.grants_skills.length > 0) {
                skillData = rawSkills[gem.grants_skills[0]];
            }

            let description = gem.support_text || null;
            let statText = [];
            let maxLevelStatText = [];
            let baseCastTime = null;
            let maxLevelCost = null;
            let requiredLevel = gem.crafting_level > 0 ? gem.crafting_level : 1;

            if (skillData) {
                if (skillData.active_skill && skillData.active_skill.description) {
                    description = skillData.active_skill.description;
                }

                baseCastTime = skillData.cast_time || null;

                if (skillData.per_level) {
                    const levels = Object.keys(skillData.per_level);
                    if (levels.length > 0) {
                        const firstLvl = skillData.per_level[levels[0]];
                        if (firstLvl && typeof firstLvl.required_level === 'number' && firstLvl.required_level > 0) {
                            requiredLevel = firstLvl.required_level;
                        }
                        const maxLevel = levels[levels.length - 1];
                        if (skillData.per_level[maxLevel].costs) {
                            maxLevelCost = skillData.per_level[maxLevel].costs;
                        }
                    }
                }

                if (skillData.stat_sets && skillData.stat_sets.length > 0) {
                    const statSet = skillData.stat_sets[0];
                    if (statSet.static && statSet.static.stat_text) {
                        statText = Object.values(statSet.static.stat_text).filter(Boolean);
                    }

                    if (statSet.per_level) {
                        const ssLevels = Object.keys(statSet.per_level);
                        if (ssLevels.length > 0) {
                            const ssMaxLevel = ssLevels[ssLevels.length - 1];
                            if (statSet.per_level[ssMaxLevel].stat_text) {
                                maxLevelStatText = Object.values(statSet.per_level[ssMaxLevel].stat_text).filter(Boolean);
                            }
                        }
                    }
                }
            }

            const combinedStatText = [...maxLevelStatText, ...statText];
            const tier = gem.crafting_level && gem.crafting_level > 0 ? gem.crafting_level : 1;

            const entry = {
                Gem: name,
                Id: gem.base_item.id,
                Tier: tier,
                Level: requiredLevel,
                Color: gem.color,
                Tags: gem.tags,
                Icon: gem.icon_dds_file,
                RecommendedSupports: gem.recommended_supports,
                RequirementWeights: gem.requirement_weights,
                CraftingTypes: gem.crafting_types,
                CraftingLevel: gem.crafting_level,
                Description: description,
                BaseCastTime: baseCastTime,
                Cost: maxLevelCost,
                StatText: combinedStatText.length > 0 ? combinedStatText : null,
                GemType: gem.gem_type
            };

            const isSpirit = gem.gem_type === 'spirit';
            const isActive = gem.gem_type === 'active';
            const isSupport = gem.gem_type === 'support';

            if (isActive || isSpirit) {
                const candidateScore = scoreGemCandidate(gem, isSpirit ? 'SpiritGem' : 'SkillGem');
                const existing = skillGemsMap.get(name);
                if (!existing || candidateScore > existing._score) {
                    skillGemsMap.set(name, { ...entry, _score: candidateScore });
                }
            } else if (isSupport) {
                const candidateScore = scoreGemCandidate(gem, 'SupportGem');
                const existing = supportGemsMap.get(name);
                if (!existing || candidateScore > existing._score) {
                    supportGemsMap.set(name, { ...entry, _score: candidateScore });
                }
            }
        });

        const stripScore = ({ _score, ...rest }) => rest;
        const skillGems = Array.from(skillGemsMap.values()).map(stripScore);
        const supportGems = Array.from(supportGemsMap.values()).map(stripScore);

        skillGems.sort((a, b) => a.Gem.localeCompare(b.Gem));
        supportGems.sort((a, b) => a.Gem.localeCompare(b.Gem));

        fs.writeFileSync(SKILL_GEMS_FILE, JSON.stringify(skillGems, null, 4));
        console.log(`Saved ${skillGems.length} skill gems to ${SKILL_GEMS_FILE}`);

        fs.writeFileSync(SUPPORT_GEMS_FILE, JSON.stringify(supportGems, null, 4));
        console.log(`Saved ${supportGems.length} support gems to ${SUPPORT_GEMS_FILE}`);

        fs.writeFileSync(SPIRIT_GEMS_FILE, JSON.stringify(spiritGems, null, 4));
        console.log(`Cleared spirit gems (now bundled with skill gems) in ${SPIRIT_GEMS_FILE}`);

    } catch (e) {
        console.error('Error:', e.message);
        process.exitCode = 1;
    }
}

updateGems();
