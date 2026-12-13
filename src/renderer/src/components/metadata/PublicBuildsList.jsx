import React, { useState, useEffect, useMemo } from 'react';
import { useBuildStore, showAlert, executePob2Import } from '../../store/useBuildStore';
import { normalizePob2Url, parseImportedBuild } from '../../utils/buildFileActions';

function compareVersionsDesc(a, b) {
  const pa = String(a || '').split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b || '').split('.').map(n => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const diff = (pb[i] || 0) - (pa[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function parseBuildTags(tagsStr) {
  if (Array.isArray(tagsStr)) return tagsStr.filter(Boolean);
  if (!tagsStr || typeof tagsStr !== 'string') return [];
  try {
    const parsed = JSON.parse(tagsStr);
    return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
  } catch {
    return [];
  }
}

export default function PublicBuildsList() {
  const storeAscendancies = useBuildStore((state) => state.ascendancies);
  const [builds, setBuilds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [importingId, setImportingId] = useState(null);

  const [selectedVersion, setSelectedVersion] = useState('');
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedAscendancy, setSelectedAscendancy] = useState('');
  const [sortBy, setSortBy] = useState('newest');

  useEffect(() => {
    const controller = new AbortController();
    async function fetchBuilds() {
      try {
        const response = await fetch('/api/public_builds', { signal: controller.signal });
        if (!response.ok) {
          throw new Error('Failed to fetch builds');
        }
        const data = await response.json();
        setBuilds(data);
        const versions = Array.from(new Set(data.map(b => b.game_version).filter(Boolean))).sort(compareVersionsDesc);
        if (versions.length > 0) {
          setSelectedVersion(versions[0]);
        }
      } catch (err) {
        if (err.name !== 'AbortError') {
          setError(err.message);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }
    fetchBuilds();
    return () => controller.abort();
  }, []);

  const handleLoadBuild = async (build) => {
    if (importingId !== null) return;
    setImportingId(build.id);
    try {
      const rawUrl = normalizePob2Url(build.pobb_url);
      const response = await fetch(`/api/pob2/fetch?url=${encodeURIComponent(rawUrl)}`);
      if (!response.ok) {
        throw new Error('Failed to fetch build data from proxy');
      }
      const rawPayload = await response.text();
      const parsedBuild = await parseImportedBuild(rawPayload);

      // Keep the scraped build name if the parsed one is generic
      if (parsedBuild.trees && parsedBuild.trees.length > 0) {
        if (!parsedBuild.trees[0].title || parsedBuild.trees[0].title.startsWith('Tree ')) {
          parsedBuild.trees[0].title = build.build_name;
        }
      }

      parsedBuild.buildName = build.build_name;
      parsedBuild.author = build.author;

      await executePob2Import(parsedBuild);
    } catch (err) {
      await showAlert('Error', 'Error loading build: ' + err.message);
    } finally {
      setImportingId(null);
    }
  };

  const versions = useMemo(() => {
    const set = new Set();
    builds.forEach(b => {
      if (b.game_version) set.add(b.game_version);
    });
    return Array.from(set).sort(compareVersionsDesc);
  }, [builds]);

  // Full playable class roster + build counts scoped to selectedVersion
  const classes = useMemo(() => {
    const counts = new Map();
    for (const asc of storeAscendancies) {
      if (asc.baseClass && !counts.has(asc.baseClass)) {
        counts.set(asc.baseClass, 0);
      }
    }
    for (const b of builds) {
      if (b.class_name && !counts.has(b.class_name)) {
        counts.set(b.class_name, 0);
      }
      if (b.class_name && (!selectedVersion || b.game_version === selectedVersion)) {
        counts.set(b.class_name, (counts.get(b.class_name) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, count]) => ({ name, count }));
  }, [builds, storeAscendancies, selectedVersion]);

  // Full playable ascendancy roster + build counts scoped to selectedVersion & selectedClass
  const ascendancies = useMemo(() => {
    const counts = new Map();
    for (const asc of storeAscendancies) {
      if (selectedClass && asc.baseClass !== selectedClass) continue;
      if (asc.shortName && !counts.has(asc.shortName)) {
        counts.set(asc.shortName, 0);
      }
    }
    for (const b of builds) {
      if (!b.ascendancy_name || b.ascendancy_name === 'None') continue;
      if (selectedClass && b.class_name !== selectedClass) continue;
      if (!counts.has(b.ascendancy_name)) {
        counts.set(b.ascendancy_name, 0);
      }
      if (!selectedVersion || b.game_version === selectedVersion) {
        counts.set(b.ascendancy_name, (counts.get(b.ascendancy_name) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, count]) => ({ name, count }));
  }, [builds, storeAscendancies, selectedVersion, selectedClass]);

  const handleVersionChange = (e) => {
    setSelectedVersion(e.target.value);
  };

  const handleClassChange = (e) => {
    setSelectedClass(e.target.value);
    setSelectedAscendancy('');
  };

  // Filter and sort builds based on version/class/ascendancy selects and sortBy method
  const filteredAndSortedBuilds = useMemo(() => {
    const filtered = builds.filter(b => {
      const matchesVersion = !selectedVersion || b.game_version === selectedVersion;
      const matchesClass = !selectedClass || b.class_name === selectedClass;
      const matchesAscendancy = !selectedAscendancy || b.ascendancy_name === selectedAscendancy;
      return matchesVersion && matchesClass && matchesAscendancy;
    });

    const parseMetric = (val) => {
      if (!val) return 0;
      const s = val.toLowerCase().trim();
      const n = parseFloat(s.replace(/[^0-9.]/g, '')) || 0;
      if (s.includes('b')) return n * 1000000000;
      if (s.includes('m')) return n * 1000000;
      if (s.includes('k')) return n * 1000;
      return n;
    };

    return filtered.sort((a, b) => {
      if (sortBy === 'popularity') {
        const popA = parseInt((a.popularity || '').replace(/[^0-9]/g, ''), 10) || 0;
        const popB = parseInt((b.popularity || '').replace(/[^0-9]/g, ''), 10) || 0;
        if (popB !== popA) return popB - popA;
      } else if (sortBy === 'dps') {
        const diff = parseMetric(b.dps) - parseMetric(a.dps);
        if (diff !== 0) return diff;
      } else if (sortBy === 'ehp') {
        const diff = parseMetric(b.ehp) - parseMetric(a.ehp);
        if (diff !== 0) return diff;
      }

      const verDiff = compareVersionsDesc(a.game_version, b.game_version);
      if (verDiff !== 0) return verDiff;
      return b.id - a.id;
    });
  }, [builds, selectedVersion, selectedClass, selectedAscendancy, sortBy]);

  return (
    <div className="community-builds-container">
      <div className="panel-section-title">Community Builds</div>

      <div className="build-filters-bar" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={{ display: 'flex', gap: '8px' }}>
          <select value={selectedClass} onChange={handleClassChange} className="form-control">
            <option value="">All Classes</option>
            {classes.map(cls => (
              <option key={cls.name} value={cls.name}>{cls.name} ({cls.count})</option>
            ))}
          </select>
          <select
            value={selectedAscendancy}
            onChange={(e) => setSelectedAscendancy(e.target.value)}
            className="form-control"
            disabled={!selectedClass && ascendancies.length === 0}
          >
            <option value="">All Ascendancies</option>
            {ascendancies.map(asc => (
              <option key={asc.name} value={asc.name}>{asc.name} ({asc.count})</option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '2px 0' }}>
          <select
            value={selectedVersion}
            onChange={handleVersionChange}
            className="form-control"
            style={{ height: '28px', padding: '2px 6px', fontSize: '11px', flex: 1 }}
            aria-label="Filter by game version"
          >
            <option value="">All Versions</option>
            {versions.map(ver => (
              <option key={ver} value={ver}>v{ver}</option>
            ))}
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="form-control"
            style={{ height: '28px', padding: '2px 6px', fontSize: '11px', flex: 1 }}
            aria-label="Sort builds"
          >
            <option value="newest">Newest</option>
            <option value="popularity">Popularity (♥)</option>
            <option value="dps">Highest DPS (⚔)</option>
            <option value="ehp">Highest EHP (🛡)</option>
          </select>
        </div>
      </div>

      <div className="builds-list-content">
        {loading && <div className="changelog-state"><div className="changelog-spinner" /></div>}
        {error && <div className="changelog-state changelog-error">⚠ {error}</div>}

        {!loading && !error && filteredAndSortedBuilds.length === 0 && (
          <div className="build-empty-state">
            <span>No builds found matching the selected filters.</span>
          </div>
        )}

        {!loading && !error && filteredAndSortedBuilds.map(build => {
          const classLower = (build.class_name || '').toLowerCase();
          const badgeClass = `build-card-badge badge-${classLower || 'default'}`;
          const badgeText = build.ascendancy_name && build.ascendancy_name !== 'None'
            ? build.ascendancy_name
            : (build.class_name || 'Class');
          const tags = parseBuildTags(build.tags);

          return (
            <div
              key={build.id}
              className="build-card"
              style={importingId === build.id ? { opacity: 0.65, pointerEvents: 'none' } : undefined}
              onClick={() => handleLoadBuild(build)}
            >
              <div className="build-card-header">
                <span className="build-card-title" title={build.build_name}>
                  {build.build_name}
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                  {build.game_version && (
                    <span className="build-card-version">v{build.game_version}</span>
                  )}
                  {build.popularity && (
                    <span className="build-card-popularity">♥ {build.popularity}</span>
                  )}
                </div>
              </div>

              <div className="build-card-meta">
                <span className={badgeClass}>{badgeText}</span>
                {build.author && (
                  <span className="build-card-author">by {build.author}</span>
                )}
              </div>

              {(build.dps || build.ehp || tags.length > 0 || build.source === 'maxroll') && (
                <div className="build-card-stats">
                  {build.source === 'maxroll' && (
                    <span className="build-card-source">Maxroll</span>
                  )}
                  {tags.slice(0, 3).map(tag => (
                    <span key={tag} className="build-tag-pill">{tag}</span>
                  ))}
                  {build.dps && (
                    <span className="build-stat-pill">
                      <span className="build-stat-icon swords">⚔</span> {build.dps}
                    </span>
                  )}
                  {build.ehp && (
                    <span className="build-stat-pill">
                      <span className="build-stat-icon shield">🛡</span> {build.ehp}
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
