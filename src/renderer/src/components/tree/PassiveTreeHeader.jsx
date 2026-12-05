import React from 'react';
import { useBuildStore, showConfirm } from '../../store/useBuildStore';

export default function PassiveTreeHeader() {
  const passive_trees = useBuildStore((state) => state.buildState.passive_trees);
  const currentTreeIndex = useBuildStore((state) => state.currentTreeIndex);
  
  const setCurrentTreeIndex = useBuildStore((state) => state.setCurrentTreeIndex);
  const addTreeVariant = useBuildStore((state) => state.addTreeVariant);
  const duplicateTreeVariant = useBuildStore((state) => state.duplicateTreeVariant);
  const deleteTreeVariant = useBuildStore((state) => state.deleteTreeVariant);
  const updateTreeVariantInterval = useBuildStore((state) => state.updateTreeVariantInterval);

  const currentTree = passive_trees[currentTreeIndex] || passive_trees[0];

  const buildVariantLabel = (tree, index) => {
    let label = `Variant ${index + 1}`;
    if (tree.level_interval !== null && tree.level_interval !== undefined) {
      if (Array.isArray(tree.level_interval)) {
        const [min, max] = tree.level_interval;
        if (min === 0 && max === 100) label += " (All Levels)";
        else if (max === 100)         label += ` (Lvl ${min}+)`;
        else                          label += ` (Lvl ${min}–${max})`;
      } else {
        label += ` (Lvl ${tree.level_interval}+)`;
      }
    } else {
      label += " (All Levels)";
    }
    return label;
  };

  const handleDropdownChange = (e) => {
    setCurrentTreeIndex(parseInt(e.target.value) || 0);
  };

  const handleMinLvlChange = (e) => {
    const minVal = parseInt(e.target.value);
    const maxVal = Array.isArray(currentTree.level_interval) ? currentTree.level_interval[1] : 100;
    const interval = (!isNaN(minVal) || !isNaN(maxVal))
      ? [isNaN(minVal) ? 0 : minVal, isNaN(maxVal) ? 100 : maxVal]
      : null;
    updateTreeVariantInterval(currentTreeIndex, interval);
  };

  const handleMaxLvlChange = (e) => {
    const minVal = Array.isArray(currentTree.level_interval)
      ? currentTree.level_interval[0]
      : (currentTree.level_interval !== null && currentTree.level_interval !== undefined ? currentTree.level_interval : 0);
    const maxVal = parseInt(e.target.value);
    const interval = (!isNaN(minVal) || !isNaN(maxVal))
      ? [isNaN(minVal) ? 0 : minVal, isNaN(maxVal) ? 100 : maxVal]
      : null;
    updateTreeVariantInterval(currentTreeIndex, interval);
  };

  const handleDeleteClick = async () => {
    if (await showConfirm("Delete Tree", "Delete this passive tree variant? All allocated nodes for it will be lost.")) {
      deleteTreeVariant(currentTreeIndex);
    }
  };

  let minLvlVal = "";
  let maxLvlVal = "";
  if (currentTree && currentTree.level_interval !== null && currentTree.level_interval !== undefined) {
    if (Array.isArray(currentTree.level_interval)) {
      minLvlVal = currentTree.level_interval[0] ?? "";
      maxLvlVal = currentTree.level_interval[1] ?? "";
    } else {
      minLvlVal = currentTree.level_interval;
      maxLvlVal = 100;
    }
  }

  return (
    <div className="tree-variant-bar flex-between">
      <div className="flex-row" style={{ alignItems: 'center', gap: '10px', flexGrow: 1 }}>
        <label htmlFor="tree-variant-dropdown" className="tree-variant-label">Tree Variant:</label>
        <select 
          id="tree-variant-dropdown" 
          className="form-control tree-variant-select"
          value={currentTreeIndex}
          onChange={handleDropdownChange}
        >
          {passive_trees.map((tree, i) => (
            <option key={i} value={i}>{buildVariantLabel(tree, i)}</option>
          ))}
        </select>
      </div>

      <div className="tree-variant-actions" style={{ alignItems: 'center' }}>
        <div className="flex-row" style={{ alignItems: 'center', gap: '6px' }}>
          <span style={{ color: '#aaa', fontSize: '0.9em' }}>Lvl Range:</span>
          <input 
            type="number" 
            id="tree-lvl-min" 
            className="form-control tree-lvl-input" 
            placeholder="1"
            value={minLvlVal}
            onChange={handleMinLvlChange}
            onFocus={(e) => e.target.select()}
          />
          <span className="tree-variant-sep">-</span>
          <input 
            type="number" 
            id="tree-lvl-max" 
            className="form-control tree-lvl-input" 
            placeholder="100"
            value={maxLvlVal}
            onChange={handleMaxLvlChange}
            onFocus={(e) => e.target.select()}
          />
        </div>

        <button 
          id="btn-tree-duplicate" 
          className="btn btn-secondary"
          onClick={() => duplicateTreeVariant(currentTreeIndex)}
        >
          Duplicate
        </button>
        
        <button 
          id="btn-tree-add-new" 
          className="btn btn-secondary"
          onClick={addTreeVariant}
        >
          + New
        </button>

        {passive_trees.length > 1 && (
          <button 
            id="btn-tree-delete" 
            className="btn btn-danger"
            onClick={handleDeleteClick}
          >
            Delete
          </button>
        )}
      </div>
    </div>
  );
}
