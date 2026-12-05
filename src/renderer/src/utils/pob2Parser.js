function decodeXmlEntities(str) {
  if (!str) return '';
  return str
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function parseItemText(rawText) {
  let textContent = decodeXmlEntities(rawText.trim());
  let lines = textContent.split('\n').map(l => l.trim()).filter(l => l);

  let hasArmour = false;
  let hasEvasion = false;
  let hasEnergyShield = false;
  for (const line of lines) {
    if (line.startsWith('Armour:') || line.startsWith('Armor:')) hasArmour = true;
    if (line.startsWith('Evasion:')) hasEvasion = true;
    if (line.startsWith('Energy Shield:')) hasEnergyShield = true;
  }

  const defenseTypes = [];
  if (hasArmour) defenseTypes.push("Armour");
  if (hasEvasion) defenseTypes.push("Evasion");
  if (hasEnergyShield) defenseTypes.push("Energy Shield");
  const defenseTag = defenseTypes.length > 0 ? `<green>{${defenseTypes.join('/')}}` : "";

  let uniqueName = "";
  let itemName = "";
  let rarity = "";
  const rarityIdx = lines.findIndex(l => l.toUpperCase().startsWith('RARITY: '));
  if (rarityIdx !== -1) {
    rarity = lines[rarityIdx].substring(8).trim().toUpperCase();
    if (rarity === 'UNIQUE') {
      if (lines[rarityIdx + 1]) {
        uniqueName = lines[rarityIdx + 1].replace(/\{[^}]+\}/g, '').trim();
      }
    } else if (rarity === 'RARE' || rarity === 'MAGIC') {
      const line1 = lines[rarityIdx + 1] || "";
      const line2 = lines[rarityIdx + 2] || "";

      const isMeta = (str) => {
        const metaPrefixes = [
          'LevelReq: ', 'Sockets: ', 'Quality: ', 'Suffix: ', 'Prefix: ',
          'Crafted: ', 'Energy Shield: ', 'Evasion: ', 'Armour: ', 'Spirit: ',
          'Charm Slots: ', 'Rune: ', 'Implicits: '
        ];
        return metaPrefixes.some(p => str.startsWith(p));
      };

      if (rarity === 'RARE') {
        if (line1 === 'New Item' || line1 === 'Crafted') {
          itemName = (!isMeta(line2) && line2) ? line2 : line1;
        } else if (!isMeta(line2) && line2 && line2 !== line1) {
          itemName = line1 + " " + line2;
        } else {
          itemName = line1;
        }
      } else {
        itemName = line1;
      }
      itemName = itemName.replace(/\{[^}]+\}/g, '').trim();
    }
  }

  const implicitsIdx = lines.findIndex(l => l.startsWith('Implicits: '));
  if (implicitsIdx !== -1) {
    lines = lines.slice(implicitsIdx + 1);
  } else {
    let lastMetaIdx = -1;
    const metaPrefixes = [
      'LevelReq: ', 'Sockets: ', 'Quality: ', 'Suffix: ', 'Prefix: ',
      'Crafted: ', 'Energy Shield: ', 'Evasion: ', 'Armour: ', 'Spirit: ',
      'Charm Slots: ', 'Rune: '
    ];
    for (let i = 0; i < lines.length; i++) {
      if (metaPrefixes.some(p => lines[i].startsWith(p))) {
        lastMetaIdx = i;
      }
    }
    if (lastMetaIdx !== -1) {
      lines = lines.slice(lastMetaIdx + 1);
    } else if (lines.length > 3) {
      lines = lines.slice(3);
    }
  }

  lines = lines.map(l => l.replace(/\{[^}]+\}/g, '').trim()).filter(l => l);

  let additionalText = lines.join('\n');
  if (defenseTag) {
    additionalText = defenseTag + (additionalText ? '\n' + additionalText : '');
  }
  if (rarity === 'RARE' && itemName) {
    additionalText = `<yellow>{${itemName}}` + (additionalText ? '\n' + additionalText : '');
  } else if (rarity === 'MAGIC' && itemName) {
    additionalText = `<blue>{${itemName}}` + (additionalText ? '\n' + additionalText : '');
  }

  return {
    additional_text: additionalText,
    unique_name: uniqueName
  };
}

function isSupportGemId(gemId) {
  if (!gemId) return false;
  return gemId.includes('SupportGem') || gemId.toLowerCase().includes('support');
}

function buildSkillsFromGemGroups(gemGroups) {
  const skillsMap = {};
  for (const parsedGems of gemGroups) {
    if (!parsedGems || parsedGems.length === 0) continue;

    // Identify the active skill gem instead of blindly assuming index 0
    let activeIdx = parsedGems.findIndex(g =>
      g.id.includes('SkillGem') || g.id.includes('SpiritGem')
    );
    if (activeIdx === -1) {
      activeIdx = parsedGems.findIndex(g => !isSupportGemId(g.id));
    }
    if (activeIdx === -1) activeIdx = 0;

    const activeGem = parsedGems[activeIdx];
    let existingSkill = skillsMap[activeGem.id];
    if (!existingSkill) {
      existingSkill = {
        id: activeGem.id,
        level_interval: null,
        additional_text: "",
        support_skills: []
      };
      skillsMap[activeGem.id] = existingSkill;
    }

    for (let i = 0; i < parsedGems.length; i++) {
      if (i === activeIdx) continue;
      const supportId = parsedGems[i].id;
      if (!existingSkill.support_skills.some(sup => sup.id === supportId)) {
        existingSkill.support_skills.push({
          id: supportId,
          level_interval: null,
          additional_text: ""
        });
      }
    }
  }
  return Object.values(skillsMap);
}

const SLOT_NAME_MAPPING = {
  "Helmet": "Helm1",
  "Amulet": "Amulet1",
  "Weapon 1": "Weapon1",
  "Body Armour": "BodyArmour1",
  "Weapon 2": "Offhand1",
  "Weapon 1 Swap": "Weapon2",
  "Gloves": "Gloves1",
  "Ring 1": "Ring1",
  "Ring 2": "Ring2",
  "Belt": "Belt1",
  "Boots": "Boots1"
};

function parseWithDOM(decompressed) {
  const doc = new DOMParser().parseFromString(decompressed, 'text/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    return null;
  }

  const buildEl = doc.querySelector('Build');
  const className = buildEl?.getAttribute('className') || null;
  const ascendancyName = buildEl?.getAttribute('ascendClassName') || null;

  const rawSpecs = Array.from(doc.querySelectorAll('Tree > Spec')).map((spec, idx) => ({
    title: spec.getAttribute('title') || `Tree ${idx + 1}`,
    nodesAttr: spec.getAttribute('nodes') || ''
  }));

  const skillSets = [];
  const skillsEl = doc.querySelector('Skills');
  if (skillsEl) {
    const extractGroups = (parentEl) => {
      const groups = [];
      for (const skillEl of Array.from(parentEl.querySelectorAll(':scope > Skill'))) {
        if (skillEl.getAttribute('enabled') === 'false') continue;
        const gems = [];
        for (const gemEl of Array.from(skillEl.querySelectorAll(':scope > Gem'))) {
          if (gemEl.getAttribute('enabled') === 'false') continue;
          const gemId = gemEl.getAttribute('gemId');
          if (gemId) {
            gems.push({ id: gemId });
          }
        }
        if (gems.length > 0) groups.push(gems);
      }
      return groups;
    };

    const setEls = Array.from(skillsEl.querySelectorAll(':scope > SkillSet'));
    if (setEls.length > 0) {
      setEls.forEach((setEl, idx) => {
        skillSets.push({
          title: setEl.getAttribute('title') || `Skill Set ${idx + 1}`,
          skills: buildSkillsFromGemGroups(extractGroups(setEl))
        });
      });
    } else {
      const parsedSkills = buildSkillsFromGemGroups(extractGroups(skillsEl));
      if (parsedSkills.length > 0) {
        skillSets.push({ title: "Default Skill Set", skills: parsedSkills });
      }
    }
  }

  const itemsMap = {};
  const itemSets = [];
  let activeItemSetId = "1";
  const itemsEl = doc.querySelector('Items');
  if (itemsEl) {
    activeItemSetId = itemsEl.getAttribute('activeItemSet') || "1";
    for (const itemEl of Array.from(itemsEl.querySelectorAll(':scope > Item'))) {
      const id = itemEl.getAttribute('id');
      if (id) {
        itemsMap[id] = parseItemText(itemEl.textContent || '');
      }
    }

    for (const setEl of Array.from(itemsEl.querySelectorAll(':scope > ItemSet'))) {
      const setId = setEl.getAttribute('id') || "1";
      const setTitle = setEl.getAttribute('title') || `Item Set ${setId}`;
      const setSlots = [];
      for (const slotEl of Array.from(setEl.querySelectorAll(':scope > Slot'))) {
        const name = slotEl.getAttribute('name');
        const itemId = slotEl.getAttribute('itemId');
        const mappedSlotId = name ? SLOT_NAME_MAPPING[name] : null;
        if (mappedSlotId && itemId && itemId !== "0" && itemsMap[itemId]) {
          const itemData = itemsMap[itemId];
          const slotObj = {
            inventory_id: mappedSlotId,
            additional_text: itemData.additional_text
          };
          if (itemData.unique_name) slotObj.unique_name = itemData.unique_name;
          if (!setSlots.some(s => s.inventory_id === mappedSlotId)) {
            setSlots.push(slotObj);
          }
        }
      }
      itemSets.push({ id: setId, title: setTitle, inventory_slots: setSlots });
    }
  }

  if (itemSets.length === 0) {
    itemSets.push({ id: "1", title: "Default Item Set", inventory_slots: [] });
  }

  return { className, ascendancyName, rawSpecs, skillSets, itemSets, activeItemSetId };
}

function parseWithRegex(decompressed) {
  const classNameMatch = decompressed.match(/<Build[^>]*className="([^"]*)"/);
  const ascendNameMatch = decompressed.match(/<Build[^>]*ascendClassName="([^"]*)"/);
  const className = classNameMatch ? decodeXmlEntities(classNameMatch[1]) : null;
  const ascendancyName = ascendNameMatch ? decodeXmlEntities(ascendNameMatch[1]) : null;

  const specBlocks = decompressed.match(/<Spec[^>]*>/g) || [];
  const rawSpecs = specBlocks.map((spec, idx) => {
    const titleMatch = spec.match(/title="([^"]*)"/);
    const nodesMatch = spec.match(/nodes="([^"]*)"/);
    return {
      title: titleMatch ? decodeXmlEntities(titleMatch[1]) : `Tree ${idx + 1}`,
      nodesAttr: nodesMatch ? nodesMatch[1] : null
    };
  }).filter(s => s.nodesAttr !== null);

  const skillSets = [];
  const skillsWrapperMatch = decompressed.match(/<Skills\b[^>]*>([\s\S]*?)<\/Skills>/);
  if (skillsWrapperMatch) {
    const skillsInner = skillsWrapperMatch[1];
    // Match non-self-closing <SkillSet ...>...</SkillSet>
    const setRegex = /<SkillSet\b([^>]*?)(?:\/>|>([\s\S]*?)<\/SkillSet>)/g;
    const setMatches = Array.from(skillsInner.matchAll(setRegex));

    const parseSkillsFromBlock = (blockStr) => {
      if (!blockStr) return [];
      const skillRegex = /<Skill\b([^>]*?)(?:\/>|>([\s\S]*?)<\/Skill>)/g;
      const groups = [];
      for (const m of blockStr.matchAll(skillRegex)) {
        const attrs = m[1] || '';
        const body = m[2] || '';
        if (/enabled="false"/.test(attrs)) continue;

        const gemStrs = body.match(/<Gem\b[^>]*>/g) || [];
        const parsedGems = [];
        for (const gemStr of gemStrs) {
          if (/enabled="false"/.test(gemStr)) continue;
          const idMatch = gemStr.match(/gemId="([^"]*)"/);
          if (idMatch) {
            parsedGems.push({ id: idMatch[1] });
          }
        }
        if (parsedGems.length > 0) groups.push(parsedGems);
      }
      return buildSkillsFromGemGroups(groups);
    };

    if (setMatches.length > 0) {
      setMatches.forEach((m, idx) => {
        const attrs = m[1] || '';
        const body = m[2] || '';
        const titleMatch = attrs.match(/title="([^"]*)"/);
        skillSets.push({
          title: titleMatch ? decodeXmlEntities(titleMatch[1]) : `Skill Set ${idx + 1}`,
          skills: parseSkillsFromBlock(body)
        });
      });
    } else {
      const parsedSkills = parseSkillsFromBlock(skillsInner);
      if (parsedSkills.length > 0) {
        skillSets.push({ title: "Default Skill Set", skills: parsedSkills });
      }
    }
  }

  const itemsMap = {};
  const itemSets = [];
  let activeItemSetId = "1";
  const itemsMatch = decompressed.match(/<Items\b([^>]*)>([\s\S]*?)<\/Items>/);
  if (itemsMatch) {
    const itemsAttrs = itemsMatch[1];
    const itemsInner = itemsMatch[2];
    const activeSetMatch = itemsAttrs.match(/activeItemSet="([^"]*)"/);
    if (activeSetMatch) activeItemSetId = activeSetMatch[1];

    const itemRegex = /<Item\b([^>]*?)(?:\/>|>([\s\S]*?)<\/Item>)/g;
    for (const m of itemsInner.matchAll(itemRegex)) {
      const attrs = m[1] || '';
      const body = m[2] || '';
      const idMatch = attrs.match(/id="([^"]*)"/);
      if (idMatch) {
        itemsMap[idMatch[1]] = parseItemText(body.replace(/<[^>]+>/g, ''));
      }
    }

    const itemSetRegex = /<ItemSet\b([^>]*?)(?:\/>|>([\s\S]*?)<\/ItemSet>)/g;
    for (const m of itemsInner.matchAll(itemSetRegex)) {
      const attrs = m[1] || '';
      const body = m[2] || '';
      const idMatch = attrs.match(/id="([^"]*)"/);
      const titleMatch = attrs.match(/title="([^"]*)"/);
      const setId = idMatch ? idMatch[1] : "1";
      const setTitle = titleMatch ? decodeXmlEntities(titleMatch[1]) : `Item Set ${setId}`;

      const setSlots = [];
      const slotStrs = body.match(/<Slot\b[^>]*\/?>/g) || [];
      for (const slotStr of slotStrs) {
        const nameMatch = slotStr.match(/name="([^"]*)"/);
        const itemIdMatch = slotStr.match(/itemId="([^"]*)"/);
        if (nameMatch && itemIdMatch) {
          const mappedSlotId = SLOT_NAME_MAPPING[decodeXmlEntities(nameMatch[1])];
          const itemId = itemIdMatch[1];
          if (mappedSlotId && itemId !== "0" && itemsMap[itemId]) {
            const itemData = itemsMap[itemId];
            const slotObj = {
              inventory_id: mappedSlotId,
              additional_text: itemData.additional_text
            };
            if (itemData.unique_name) slotObj.unique_name = itemData.unique_name;
            if (!setSlots.some(s => s.inventory_id === mappedSlotId)) {
              setSlots.push(slotObj);
            }
          }
        }
      }
      itemSets.push({ id: setId, title: setTitle, inventory_slots: setSlots });
    }
  }

  if (itemSets.length === 0) {
    itemSets.push({ id: "1", title: "Default Item Set", inventory_slots: [] });
  }

  return { className, ascendancyName, rawSpecs, skillSets, itemSets, activeItemSetId };
}

export async function parsePob2(code, providedMapping = null, options = {}) {
  if (!code) throw new Error("No code provided.");
  const { skipPassives = false } = options;

  // 1. base64 decode
  const b64 = code.trim().replace(/-/g, '+').replace(/_/g, '/');
  let binStr;
  try {
    binStr = atob(b64);
  } catch (err) {
    throw new Error("Invalid base64 encoding.");
  }

  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }

  // 2. zlib inflate via streaming DecompressionStream (no writer backpressure deadlock)
  let decompressed = "";
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
    decompressed = await new Response(stream).text();
  } catch (err) {
    throw new Error("Failed to decompress PoB2 data: " + err.message);
  }

  // 3. Parse XML (prefer DOMParser in browser, safe regex fallback in Node/Worker)
  let parsed = null;
  if (typeof DOMParser !== 'undefined') {
    parsed = parseWithDOM(decompressed);
  }
  if (!parsed) {
    parsed = parseWithRegex(decompressed);
  }

  // 4. Map passive trees unless skipped
  let trees = [];
  if (!skipPassives) {
    let mapping = providedMapping;
    if (!mapping) {
      try {
        const res = await fetch("data/passive_mapping.json");
        if (!res.ok) throw new Error("Network response was not ok");
        mapping = await res.json();
        if (!mapping) throw new Error("Mapping data is empty");
      } catch (err) {
        throw new Error("passive_mapping.json mapping file not found or failed to load: " + err.message);
      }
    }

    for (const spec of parsed.rawSpecs) {
      const numericNodes = (spec.nodesAttr || '').split(',').map(n => n.trim()).filter(Boolean);
      const stringNodes = [];
      for (const num of numericNodes) {
        if (mapping[num]) stringNodes.push(mapping[num]);
      }

      const mainNodesCount = stringNodes.filter(n => !n.toLowerCase().includes('ascendancy')).length;
      let minLevel = 1;
      if (trees.length > 0) {
        const prevMax = trees[trees.length - 1].level_interval[1];
        if (prevMax < 100) minLevel = prevMax + 1;
      }
      const maxLevel = mainNodesCount > 0 ? Math.min(100, mainNodesCount) : 100;
      if (minLevel > maxLevel) minLevel = Math.max(1, maxLevel);

      trees.push({
        title: spec.title,
        passives: stringNodes,
        level_interval: [minLevel, maxLevel]
      });
    }

    if (trees.length === 0) {
      throw new Error("Could not find nodes in PoB2 build data.");
    }
  } else {
    trees = parsed.rawSpecs.map(s => ({
      title: s.title,
      passives: [],
      level_interval: [1, 100]
    }));
  }

  let activeItemSetIdx = parsed.itemSets.findIndex(s => s.id === parsed.activeItemSetId);
  if (activeItemSetIdx === -1) activeItemSetIdx = 0;

  return {
    passives: trees[0]?.passives || [],
    className: parsed.className,
    ascendancyName: parsed.ascendancyName,
    skills: parsed.skillSets.length > 0 ? parsed.skillSets[0].skills : [],
    inventory_slots: parsed.itemSets[activeItemSetIdx]?.inventory_slots || [],
    itemSets: parsed.itemSets,
    trees,
    skillSets: parsed.skillSets
  };
}
