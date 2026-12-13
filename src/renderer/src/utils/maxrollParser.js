const MAXROLL_CLASS_FALLBACK = {
  StrFour: 'Warrior',
  IntFour: 'Witch',
  DexFour: 'Ranger',
  DexIntFour: 'Monk',
  StrDexFour: 'Mercenary',
  StrIntFour: 'Druid'
};

const MAXROLL_ATTR_TAGS = {
  0: '<red>{Strength}',
  1: '<green>{Dexterity}',
  2: '<blue>{Intelligence}'
};

const MAXROLL_SLOT_MAPPING = {
  Helm: 'Helm1',
  Amulet: 'Amulet1',
  Weapon: 'Weapon1',
  BodyArmour: 'BodyArmour1',
  Offhand: 'Offhand1',
  Weapon2: 'Weapon2',
  Gloves: 'Gloves1',
  Ring: 'Ring1',
  Ring2: 'Ring2',
  Belt: 'Belt1',
  Boots: 'Boots1'
};

function isSupportGemId(gemId) {
  if (!gemId) return false;
  return gemId.includes('SupportGem') || gemId.toLowerCase().includes('support');
}

function buildSkillsFromMaxrollStep(stepSkills) {
  const skillsMap = {};
  for (const entry of stepSkills || []) {
    const rawGems = Array.isArray(entry?.gems) ? entry.gems.filter(g => g?.id) : [];
    if (rawGems.length === 0) continue;

    let activeIdx = rawGems.findIndex(g => g.id.includes('SkillGem') || g.id.includes('SpiritGem'));
    if (activeIdx === -1) activeIdx = rawGems.findIndex(g => !isSupportGemId(g.id));
    if (activeIdx === -1) activeIdx = 0;

    const activeId = rawGems[activeIdx].id;
    if (!skillsMap[activeId]) {
      skillsMap[activeId] = {
        id: activeId,
        level_interval: null,
        additional_text: '',
        support_skills: []
      };
    }

    const target = skillsMap[activeId];
    for (let i = 0; i < rawGems.length; i++) {
      if (i === activeIdx) continue;
      const supId = rawGems[i].id;
      if (!target.support_skills.some(s => s.id === supId)) {
        target.support_skills.push({
          id: supId,
          level_interval: null,
          additional_text: ''
        });
      }
    }
  }
  return Object.values(skillsMap);
}

function extractLexicalNotes(notesObj) {
  if (!notesObj) return '';
  if (typeof notesObj === 'string') return notesObj.trim();

  const root = notesObj.root || notesObj;
  if (!Array.isArray(root?.children)) return '';

  const collectText = (node) => {
    if (!node || typeof node !== 'object') return '';
    if (typeof node.text === 'string') return node.text;
    if (node.type === 'linebreak') return '\n';
    if (Array.isArray(node.children)) {
      return node.children.map(collectText).join('');
    }
    return '';
  };

  return root.children
    .map(child => collectText(child).trim())
    .filter(Boolean)
    .join('\n');
}

function humanizeBasePath(basePath) {
  if (!basePath) return '';
  const seg = String(basePath).split('/').pop() || '';
  return seg
    .replace(/^Four/, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d+)/g, '$1 $2')
    .trim();
}

function humanizeStatLine(statKey, val) {
  const label = String(statKey)
    .replace(/^local_/, '')
    .replace(/^base_/, '')
    .replace(/_+%$/, '')
    .replace(/_%$/, '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase())
    .trim();

  if (typeof val !== 'number') return label;
  const isPct = statKey.includes('+%') || statKey.endsWith('_%') || statKey.includes('_%_');
  const sign = val > 0 && statKey.includes('+%') ? '+' : '';
  return `${label}: ${sign}${val}${isPct ? '%' : ''}`;
}

function buildItemFallbackHint(item) {
  if (!item || typeof item !== 'object') return '';
  const rarity = String(item.rarity || '').toLowerCase();
  const baseLabel = humanizeBasePath(item.base);
  const headerTag = rarity === 'rare'
    ? `<yellow>{${baseLabel || 'Rare Item'}}`
    : rarity === 'magic'
      ? `<blue>{${baseLabel || 'Magic Item'}}`
      : rarity === 'unique'
        ? `<orange>{${humanizeBasePath(item.unique) || baseLabel || 'Unique Item'}}`
        : baseLabel;

  const statLines = [];
  for (const bucket of ['implicit', 'explicit']) {
    const entries = Object.entries(item.stats?.[bucket] || {});
    for (const [key, val] of entries) {
      if (statLines.length >= 6) break;
      statLines.push(humanizeStatLine(key, val));
    }
    if (statLines.length >= 6) break;
  }

  return [headerTag, ...statLines].filter(Boolean).join('\n');
}

/**
 * Parse a Maxroll PoE2 planner profile JSON payload into the shared import structure.
 */
export async function parseMaxroll(rawInput, providedMapping = null, providedUniques = null) {
  if (!rawInput) throw new Error('No Maxroll planner payload provided.');

  let outer = rawInput;
  if (typeof rawInput === 'string') {
    try {
      outer = JSON.parse(rawInput);
    } catch (err) {
      throw new Error('Invalid Maxroll JSON payload: ' + err.message);
    }
  }

  let data = outer?.data ?? outer;
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data);
    } catch (err) {
      throw new Error('Invalid Maxroll inner planner data: ' + err.message);
    }
  }

  const profiles = Array.isArray(data?.profiles) ? data.profiles : [];
  if (profiles.length === 0) {
    throw new Error('No profiles found in Maxroll planner data.');
  }

  let mapping = providedMapping;
  if (!mapping) {
    const res = await fetch('data/passive_mapping.json');
    if (!res.ok) throw new Error('Failed to load passive_mapping.json');
    mapping = await res.json();
  }

  let uniques = providedUniques;
  if (!uniques) {
    try {
      const res = await fetch('data/uniques.json');
      if (res.ok) uniques = await res.json();
    } catch {
      uniques = [];
    }
  }

  const visualIdMap = new Map();
  if (Array.isArray(uniques)) {
    for (const u of uniques) {
      if (u?.VisualId && u?.Name && !visualIdMap.has(u.VisualId)) {
        visualIdMap.set(u.VisualId, u.Name);
      }
    }
  }

  const primaryProfile = profiles[0];
  const ascendancyId = primaryProfile.ascendancy || outer?.class || '';
  const className = ascendancyId
    ? ascendancyId.replace(/\d+[a-zA-Z]?$/, '')
    : (MAXROLL_CLASS_FALLBACK[primaryProfile.class] || '');
  const ascendancyName = ascendancyId && ascendancyId !== className ? ascendancyId : null;

  const trees = [];
  const skillSets = [];
  const itemSets = [];

  for (const prof of profiles) {
    const profName = prof?.name || '';

    // 1. Passive variants
    for (const variant of prof?.passives?.variants || []) {
      const history = Array.isArray(variant?.history) ? variant.history : [];
      const attrs = variant?.attributes || {};
      const passives = [];
      const seenIds = new Set();

      for (const numId of history) {
        const key = String(numId);
        const nodeId = mapping[key];
        if (!nodeId || seenIds.has(nodeId)) continue;
        seenIds.add(nodeId);

        const attrVal = attrs[key];
        const attrTag = attrVal !== undefined ? MAXROLL_ATTR_TAGS[attrVal] : undefined;
        if (attrTag) {
          passives.push({ id: nodeId, additional_text: attrTag });
        } else {
          passives.push(nodeId);
        }
      }

      const mainNodesCount = passives.filter(p => {
        const idStr = typeof p === 'string' ? p : p.id;
        return !idStr.toLowerCase().includes('ascendancy');
      }).length;

      let minLevel = 1;
      if (trees.length > 0) {
        const prevMax = trees[trees.length - 1].level_interval[1];
        if (prevMax < 100) minLevel = prevMax + 1;
      }
      const maxLevel = mainNodesCount > 0 ? Math.min(100, mainNodesCount) : 100;
      if (minLevel > maxLevel) minLevel = Math.max(1, maxLevel);

      const title = profiles.length > 1 && profName && profName !== variant?.name
        ? `${profName} — ${variant?.name || 'Tree'}`
        : (variant?.name || profName || `Tree ${trees.length + 1}`);

      trees.push({
        title,
        passives,
        level_interval: [minLevel, maxLevel]
      });
    }

    // 2. Skill steps
    for (const step of prof?.skills?.steps || []) {
      const skills = buildSkillsFromMaxrollStep(step?.skills);
      if (skills.length === 0) continue;

      const title = profiles.length > 1 && profName
        ? `${profName} — ${step?.name || 'Skills'}`
        : (step?.name || profName || `Skill Set ${skillSets.length + 1}`);

      skillSets.push({ title, skills });
    }

    // 3. Equipment variants
    for (const eqVar of prof?.equipment?.variants || []) {
      const slots = [];
      const slotItems = eqVar?.items || {};
      const slotMeta = eqVar?.slotMetadata || {};

      for (const [maxSlot, poeSlotId] of Object.entries(MAXROLL_SLOT_MAPPING)) {
        const itemId = slotItems[maxSlot];
        if (itemId === undefined || itemId === null) continue;

        const item = data.items?.[String(itemId)];
        const uniqueName = item?.unique ? (visualIdMap.get(item.unique) || '') : '';
        const notesText = extractLexicalNotes(slotMeta[maxSlot]?.notes);
        const additionalText = notesText || (uniqueName ? '' : buildItemFallbackHint(item));

        if (!uniqueName && !additionalText) continue;

        const slotObj = {
          inventory_id: poeSlotId,
          additional_text: additionalText
        };
        if (uniqueName) slotObj.unique_name = uniqueName;
        slots.push(slotObj);
      }

      const title = profiles.length > 1 && profName && profName !== eqVar?.name
        ? `${profName} — ${eqVar?.name || 'Gear'}`
        : (eqVar?.name || profName || `Item Set ${itemSets.length + 1}`);

      itemSets.push({
        id: eqVar?.id || String(itemSets.length + 1),
        title,
        inventory_slots: slots
      });
    }
  }

  if (trees.length === 0) {
    trees.push({ title: 'Default Tree', passives: [], level_interval: [1, 100] });
  }
  if (itemSets.length === 0) {
    itemSets.push({ id: '1', title: 'Default Item Set', inventory_slots: [] });
  }

  return {
    passives: trees[0]?.passives || [],
    className,
    ascendancyName,
    ascendancyId,
    skills: skillSets[0]?.skills || [],
    inventory_slots: itemSets[0]?.inventory_slots || [],
    itemSets,
    trees,
    skillSets
  };
}
