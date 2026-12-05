import React, { useState, useEffect, useRef } from 'react';
import { useBuildStore } from '../../store/useBuildStore';
import { getGemDisplayName, generateGemId } from '../../utils/database';

export default function Autocomplete({ 
  value, 
  onChange, 
  type, // 'gem' | 'unique'
  placeholder = "",
  className = "form-control"
}) {
  const [inputValue, setInputValue] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [isOpen, setIsOpen] = useState(false);
  
  const activeGemsDb = useBuildStore((state) => state.activeGemsDb);
  const supportGemsDb = useBuildStore((state) => state.supportGemsDb);
  const uniquesDb = useBuildStore((state) => state.uniquesDb);
  const selectedElement = useBuildStore((state) => state.selectedElement);
  const buildState = useBuildStore((state) => state.buildState);
  
  const showTooltip = useBuildStore((state) => state.showTooltip);
  const hideTooltip = useBuildStore((state) => state.hideTooltip);
  
  const containerRef = useRef(null);
  const inputRef = useRef(null);
  const isTypingRef = useRef(false);

  // Sync internal display value when external value changes
  useEffect(() => {
    if (isTypingRef.current) {
      isTypingRef.current = false;
      return;
    }
    if (type === 'gem') {
      if (value === "Metadata/Items/Gems/SkillGemNewSkill" || value === "Metadata/Items/Gems/SupportGemNewSupport") {
        setInputValue("");
      } else {
        setInputValue(getGemDisplayName(value));
      }
    } else {
      setInputValue(value || "");
    }
  }, [value, type]);

  // Focus the input when a gem is selected to edit
  useEffect(() => {
    if (type === 'gem' && inputRef.current) {
      inputRef.current.focus();
      // If it's not a new skill/support, select the text so they can overwrite it
      if (value !== "Metadata/Items/Gems/SkillGemNewSkill" && value !== "Metadata/Items/Gems/SupportGemNewSupport") {
        inputRef.current.select();
      }
    }
  }, [selectedElement, type]);

  // Close suggestions when clicking outside
  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
        hideTooltip();
      }
    };
    window.addEventListener('click', handleOutsideClick);
    return () => window.removeEventListener('click', handleOutsideClick);
  }, []);

  const filterSuggestions = (val) => {
    if (!val || val.trim().length < 1) {
      setSuggestions([]);
      setIsOpen(false);
      return;
    }

    const query = val.toLowerCase();

    if (type === 'gem' && selectedElement) {
      let db = [];

      if (selectedElement.type === 'skill') {
        db = activeGemsDb;
      } else if (selectedElement.type === 'support') {
        db = supportGemsDb;

        // Spirit gems can also accept active skill links
        if (selectedElement.skillIndex !== undefined && buildState.skills) {
          const parentSkill = buildState.skills[selectedElement.skillIndex];
          if (parentSkill && parentSkill.id) {
            const parentGemData = activeGemsDb.find(g => g.id === parentSkill.id);
            if (parentGemData && parentGemData.type === 'spirit') {
              const activeSkills = activeGemsDb.filter(g => g.type === 'skill');
              db = supportGemsDb.concat(activeSkills);
            }
          }
        }
      }

      const filtered = db.filter(item => 
        item.name.toLowerCase().includes(query) || 
        item.id.toLowerCase().includes(query)
      ).slice(0, 8);

      setSuggestions(filtered);
      setIsOpen(filtered.length > 0);
    } else if (type === 'unique' && selectedElement && selectedElement.type === 'slot') {
      if (!uniquesDb || uniquesDb.length === 0) return;

      const slotClassMap = {
        'Helm1': ['Helmet'],
        'BodyArmour1': ['Body Armour'],
        'Gloves1': ['Gloves'],
        'Boots1': ['Boots'],
        'Amulet1': ['Amulet'],
        'Ring1': ['Ring'],
        'Ring2': ['Ring'],
        'Belt1': ['Belt'],
        'Weapon1': ['Wand', 'Shield', 'Focii', 'Spear', 'Staff', 'Mace', 'Warstaff', 'Bow', 'Crossbow', 'Sceptre', 'Quiver', 'Talisman', 'Axe', 'Sword', 'Claw', 'Dagger', 'Flail', 'Two Hand Mace', 'One Hand Mace'],
        'Offhand1': ['Wand', 'Shield', 'Focii', 'Spear', 'Staff', 'Mace', 'Warstaff', 'Bow', 'Crossbow', 'Sceptre', 'Quiver', 'Talisman', 'Axe', 'Sword', 'Claw', 'Dagger', 'Flail', 'Two Hand Mace', 'One Hand Mace'],
        'Weapon2': ['Wand', 'Shield', 'Focii', 'Spear', 'Staff', 'Mace', 'Warstaff', 'Bow', 'Crossbow', 'Sceptre', 'Quiver', 'Talisman', 'Axe', 'Sword', 'Claw', 'Dagger', 'Flail', 'Two Hand Mace', 'One Hand Mace']
      };

      const allowedClasses = slotClassMap[selectedElement.id];

      const filtered = uniquesDb.filter(item => {
        if (allowedClasses && !allowedClasses.includes(item.ItemClass)) {
          if (selectedElement.id === 'Weapon1' || selectedElement.id === 'Offhand1' || selectedElement.id === 'Weapon2') {
            const nonWeapons = ['Helmet', 'Body Armour', 'Gloves', 'Boots', 'Amulet', 'Ring', 'Belt', 'Flask', 'Jewel', 'Charm'];
            if (nonWeapons.includes(item.ItemClass)) return false;
          } else {
            return false;
          }
        }
        return (
          item.Name.toLowerCase().includes(query) ||
          (item.ItemClass && item.ItemClass.toLowerCase().includes(query)) ||
          (item.Id && item.Id.toLowerCase().includes(query))
        );
      }).slice(0, 12);

      setSuggestions(filtered);
      setIsOpen(filtered.length > 0);
    }
  };

  const handleInputChange = (e) => {
    const val = e.target.value;
    isTypingRef.current = true;
    setInputValue(val);
    
    let resolvedVal = val;
    if (type === 'gem' && selectedElement) {
      let db = [];

      if (selectedElement.type === 'skill') {
        db = activeGemsDb;
      } else if (selectedElement.type === 'support') {
        db = supportGemsDb;

        // Spirit gems can also accept active skill links
        if (selectedElement.skillIndex !== undefined && buildState.skills) {
          const parentSkill = buildState.skills[selectedElement.skillIndex];
          if (parentSkill && parentSkill.id) {
            const parentGemData = activeGemsDb.find(g => g.id === parentSkill.id);
            if (parentGemData && parentGemData.type === 'spirit') {
              const activeSkills = activeGemsDb.filter(g => g.type === 'skill');
              db = supportGemsDb.concat(activeSkills);
            }
          }
        }
      }

      const lowerVal = val.toLowerCase();
      const matchedGem = db.find(g => g.name.toLowerCase() === lowerVal);
      if (matchedGem) {
        resolvedVal = matchedGem.id;
      } else {
        const gemType = selectedElement.type === 'support' ? 'support' : 'skill';
        resolvedVal = generateGemId(val, gemType);
      }
    }

    onChange(resolvedVal);
    filterSuggestions(val);
  };

  const handleSelect = (item) => {
    isTypingRef.current = false;
    if (type === 'gem') {
      onChange(item.id);
      setInputValue(item.name);
    } else if (type === 'unique') {
      onChange(item.Name);
      setInputValue(item.Name);
    }
    setIsOpen(false);
    hideTooltip();
  };

  const handleMouseEnter = (itemId) => (e) => {
    if (type !== 'gem') return;
    const rect = e.currentTarget.getBoundingClientRect();
    showTooltip(itemId, rect);
  };

  const handleMouseLeave = () => {
    hideTooltip();
  };

  return (
    <div className="autocomplete-container" ref={containerRef} style={{ position: 'relative' }}>
      <input 
        ref={inputRef}
        type="text" 
        className={className} 
        placeholder={placeholder}
        value={inputValue}
        onChange={handleInputChange}
        onFocus={(e) => {
          if (inputValue && inputValue.trim().length > 0) {
            filterSuggestions(inputValue);
          }
        }}
      />
      {isOpen && (
        <div className="autocomplete-suggestions">
          {suggestions.map((item, idx) => {
            const displayTitle = type === 'gem' ? item.name : item.Name;
            const displaySub = type === 'gem' 
              ? (item.type === 'spirit' ? 'Spirit Gem' : `Tier ${item.tier}`)
              : item.ItemClass;
            
            return (
              <div 
                key={idx}
                className="suggestion-item"
                onClick={() => handleSelect(item)}
                onMouseEnter={handleMouseEnter(type === 'gem' ? item.id : null)}
                onMouseLeave={handleMouseLeave}
              >
                <span className="sug-name">{displayTitle}</span>
                <span className="sug-details">{displaySub}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
