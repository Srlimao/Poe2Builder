const defaultStandardSlots = [
  { id: "Helm1",        label: "Helmet" },
  { id: "Amulet1",      label: "Amulet" },
  { id: "Weapon1",      label: "Weapon 1" },
  { id: "BodyArmour1",  label: "Body Armour" },
  { id: "Offhand1",     label: "Off Hand / Shield" },
  { id: "Gloves1",      label: "Gloves" },
  { id: "Ring1",        label: "Left Ring" },
  { id: "Ring2",        label: "Right Ring" },
  { id: "Belt1",        label: "Belt" },
  { id: "Boots1",       label: "Boots" }
];

function hasLevelInterval(v) {
  return v !== undefined && v !== null;
}

function isSameInterval(a, b) {
  if (!hasLevelInterval(a) && !hasLevelInterval(b)) return true;
  if (!hasLevelInterval(a) || !hasLevelInterval(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a[0] === b[0] && a[1] === b[1];
  }
  return a === b;
}

export function parsePassiveNodes(arr) {
  const nodes = [];
  arr.forEach(p => {
    if (typeof p === 'string') {
      nodes.push({ id: p, additional_text: "" });
    } else if (typeof p === 'object' && p !== null && p.id) {
      const node = { id: p.id, additional_text: p.additional_text || "" };
      if (p.weapon_set !== undefined && p.weapon_set !== null) {
        node.weapon_set = p.weapon_set;
      }
      nodes.push(node);
    }
  });
  return nodes;
}

export function loadBuildJson(json) {
  if (!json || typeof json !== 'object') return null;

  const buildState = {
    name: json.name || "Untitled Build",
    author: json.author || "",
    description: json.description || "",
    ascendancy: json.ascendancy || "",
    skills: [],
    equipment_sets: [],
    passive_trees: []
  };

  // ── Passive trees (from flat passives array) ────────────────────────
  if (Array.isArray(json.passives) && json.passives.length > 0) {
    const groups = [];
    const findGroup = (interval) => groups.find(g => isSameInterval(g.level_interval, interval));

    json.passives.forEach(p => {
      let id = "";
      let text = "";
      let interval = null;
      let weaponSet = undefined;
      if (typeof p === 'string') {
        id = p;
      } else if (typeof p === 'object' && p !== null && p.id) {
        id = p.id;
        text = p.additional_text || "";
        interval = hasLevelInterval(p.level_interval) ? p.level_interval : null;
        if (p.weapon_set !== undefined && p.weapon_set !== null) {
          weaponSet = p.weapon_set;
        }
      }
      if (id) {
        let group = findGroup(interval);
        if (!group) {
          group = { level_interval: interval, nodes: [] };
          groups.push(group);
        }
        const nodeObj = { id: id, additional_text: text };
        if (weaponSet !== undefined) nodeObj.weapon_set = weaponSet;
        group.nodes.push(nodeObj);
      }
    });

    groups.forEach(g => buildState.passive_trees.push(g));
  } else if (Array.isArray(json.passive_trees) && json.passive_trees.length > 0) {
    json.passive_trees.forEach(tree => {
      const nodes = parsePassiveNodes(tree.nodes || []);
      buildState.passive_trees.push({
        level_interval: hasLevelInterval(tree.level_interval) ? tree.level_interval : null,
        nodes
      });
    });
  }

  if (buildState.passive_trees.length === 0) {
    buildState.passive_trees.push({ level_interval: null, nodes: [] });
  }

  // ── Skills ──────────────────────────────────────────────────
  if (Array.isArray(json.skills)) {
    json.skills.forEach(s => {
      let skillObj = { id: "", level_interval: null, additional_text: "", support_skills: [] };
      if (typeof s === 'string') {
        skillObj.id = s;
      } else if (typeof s === 'object' && s !== null) {
        skillObj.id = s.id || "";
        skillObj.level_interval = hasLevelInterval(s.level_interval) ? s.level_interval : null;
        skillObj.additional_text = s.additional_text || "";
        if (Array.isArray(s.support_skills)) {
          s.support_skills.forEach(sup => {
            let supportObj = { id: "", level_interval: null, additional_text: "" };
            if (typeof sup === 'string') {
              supportObj.id = sup;
            } else if (typeof sup === 'object' && sup !== null) {
              supportObj.id = sup.id || "";
              supportObj.level_interval = hasLevelInterval(sup.level_interval) ? sup.level_interval : null;
              supportObj.additional_text = sup.additional_text || "";
            }
            skillObj.support_skills.push(supportObj);
          });
        }
      }
      buildState.skills.push(skillObj);
    });
  }

  // ── Inventory Slots ─────────────────────────────────────────
  const loadedSlots = Array.isArray(json.inventory_slots) ? json.inventory_slots : [];

  const intervals = [];
  const findIntervalIndex = (interval) => {
    return intervals.findIndex(i => isSameInterval(i, interval));
  };
  
  loadedSlots.forEach(s => {
    const interval = hasLevelInterval(s.level_interval) ? s.level_interval : null;
    if (findIntervalIndex(interval) === -1) {
      intervals.push(interval);
    }
  });

  if (intervals.length === 0) {
    intervals.push(null);
  }

  buildState.equipment_sets = intervals.map(interval => {
    const slots = defaultStandardSlots.map(s => {
      const match = loadedSlots.find(x => x.inventory_id === s.id && isSameInterval(x.level_interval, interval));
      return {
        inventory_id: s.id,
        unique_name: match?.unique_name || "",
        additional_text: match?.additional_text || ""
      };
    });

    loadedSlots.forEach(s => {
      if (!defaultStandardSlots.some(x => x.id === s.inventory_id) && isSameInterval(s.level_interval, interval)) {
        slots.push({
          inventory_id: s.inventory_id,
          unique_name: s.unique_name || "",
          additional_text: s.additional_text || ""
        });
      }
    });

    return {
      level_interval: interval,
      slots
    };
  });

  return buildState;
}

export function exportBuildJson(buildState) {
  const json = {
    name: buildState.name,
    author: buildState.author || undefined,
    description: buildState.description || undefined,
    ascendancy: buildState.ascendancy || undefined
  };

  // Passives (flattened from passive_trees to comply with spec)
  if (buildState.passive_trees && buildState.passive_trees.length > 0) {
    const passivesOut = [];
    buildState.passive_trees.forEach(tree => {
      if (tree.nodes && tree.nodes.length > 0) {
        tree.nodes.forEach(p => {
          const id = typeof p === 'string' ? p : p.id;
          const text = typeof p === 'string' ? undefined : p.additional_text;
          const weaponSet = typeof p === 'string' ? undefined : p.weapon_set;
          const hasTreeInterval = hasLevelInterval(tree.level_interval);
          const hasWeaponSet = weaponSet !== undefined && weaponSet !== null;

          if (!hasTreeInterval && !text && !hasWeaponSet) {
            passivesOut.push(id);
          } else {
            const outNode = { id: id };
            if (hasTreeInterval) outNode.level_interval = tree.level_interval;
            if (hasWeaponSet) outNode.weapon_set = weaponSet;
            if (text) outNode.additional_text = text;
            passivesOut.push(outNode);
          }
        });
      }
    });
    if (passivesOut.length > 0) {
      json.passives = passivesOut;
    }
  }

  // Skills
  json.skills = buildState.skills.map(s => {
    const out = { id: s.id };
    if (hasLevelInterval(s.level_interval)) out.level_interval = s.level_interval;
    if (s.additional_text) out.additional_text = s.additional_text;
    if (s.support_skills && s.support_skills.length > 0) {
      out.support_skills = s.support_skills.map(sup => {
        if (!sup.additional_text && !hasLevelInterval(sup.level_interval)) return sup.id;
        const supOut = { id: sup.id };
        if (hasLevelInterval(sup.level_interval)) supOut.level_interval = sup.level_interval;
        if (sup.additional_text) supOut.additional_text = sup.additional_text;
        return supOut;
      });
    }
    return out;
  });

  // Inventory slots (flattened from equipment_sets)
  if (buildState.equipment_sets && buildState.equipment_sets.length > 0) {
    const slotsOut = [];
    buildState.equipment_sets.forEach(set => {
      if (set.slots && set.slots.length > 0) {
        set.slots.forEach(s => {
          const hasConfig = s.additional_text || s.unique_name;
          if (hasConfig) {
            const outNode = { inventory_id: s.inventory_id };
            if (hasLevelInterval(set.level_interval)) outNode.level_interval = set.level_interval;
            if (s.unique_name) outNode.unique_name = s.unique_name;
            if (s.additional_text) outNode.additional_text = s.additional_text;
            slotsOut.push(outNode);
          }
        });
      }
    });
    if (slotsOut.length > 0) {
      json.inventory_slots = slotsOut;
    }
  }

  return json;
}
