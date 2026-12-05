import React, { useState } from 'react';
import { showAlert, showConfirm, useBuildStore } from '../../store/useBuildStore';

export default function SettingsModal({ isOpen, onClose }) {
  const debugMode = useBuildStore(state => state.debugMode);
  const setDebugMode = useBuildStore(state => state.setDebugMode);
  const theme = useBuildStore(state => state.theme);
  const setTheme = useBuildStore(state => state.setTheme);
  const poeUser = useBuildStore(state => state.poeUser);
  const poeLoading = useBuildStore(state => state.poeLoading);
  const loginWithPoE = useBuildStore(state => state.loginWithPoE);
  const logoutPoE = useBuildStore(state => state.logoutPoE);

  const dunhasUser = useBuildStore(state => state.dunhasUser);
  const dunhasLoading = useBuildStore(state => state.dunhasLoading);
  const cloudBuilds = useBuildStore(state => state.cloudBuilds);
  const loginWithDunhas = useBuildStore(state => state.loginWithDunhas);
  const logoutDunhas = useBuildStore(state => state.logoutDunhas);
  const saveBuildToCloud = useBuildStore(state => state.saveBuildToCloud);
  const loadCloudBuild = useBuildStore(state => state.loadCloudBuild);
  const deleteCloudBuild = useBuildStore(state => state.deleteCloudBuild);

  const [cloudBusy, setCloudBusy] = useState(false);

  if (!isOpen) return null;

  const handleCloudSave = async () => {
    setCloudBusy(true);
    try {
      await saveBuildToCloud();
      await showAlert("Cloud Save", "Build saved to your Dunhas cloud account!");
    } catch (err) {
      await showAlert("Cloud Save Failed", err.message);
    } finally {
      setCloudBusy(false);
    }
  };

  const handleCloudLoad = async (key) => {
    setCloudBusy(true);
    try {
      await loadCloudBuild(key);
      onClose();
    } catch (err) {
      await showAlert("Load Failed", err.message);
    } finally {
      setCloudBusy(false);
    }
  };

  const handleCloudDelete = async (key) => {
    if (!(await showConfirm("Delete Cloud Build", `Delete "${key}" from cloud storage?`))) return;
    setCloudBusy(true);
    try {
      await deleteCloudBuild(key);
    } catch (err) {
      await showAlert("Delete Failed", err.message);
    } finally {
      setCloudBusy(false);
    }
  };

  return (
    <div className="modal-overlay" style={{ display: 'flex' }}>
      <div className="modal-content" style={{ maxWidth: '520px', maxHeight: '90vh', overflowY: 'auto' }}>
        <div className="modal-border-top"></div>
        <h3 className="modal-title">App Settings</h3>

        <div className="settings-section" style={{ marginTop: '20px', textAlign: 'left' }}>
          <h4 style={{ color: 'var(--text-gold)', marginBottom: '10px' }}>General Settings</h4>
          
          <div style={{ marginBottom: '20px' }}>
            <label htmlFor="themeSelect" style={{ color: 'var(--text-muted)', marginBottom: '8px', fontSize: '0.9em', display: 'block', textTransform: 'uppercase', fontWeight: 600 }}>Active Theme</label>
            <select
              id="themeSelect"
              className="form-control"
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
              style={{ width: '100%' }}
            >
              <option value="default">Default RPG Gold</option>
              <option value="necrotic">Eldritch / Necrotic Green</option>
              <option value="glacial">Glacial / Frost Blue</option>
              <option value="crimson">Crimson / Vampiric Red</option>
              <option value="void">Cyberpunk / Void Purple</option>
            </select>
          </div>

          <div style={{ marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '10px' }}>
            <input 
              type="checkbox" 
              id="debugModeToggle" 
              checked={debugMode} 
              onChange={(e) => setDebugMode(e.target.checked)} 
              style={{ accentColor: 'var(--text-gold)', width: '16px', height: '16px' }}
            />
            <label htmlFor="debugModeToggle" style={{ color: '#fff', cursor: 'pointer', fontSize: '0.95em' }}>Enable Developer Debug Mode (shows raw node data on hover)</label>
          </div>

          <h4 style={{ color: 'var(--text-gold)', marginBottom: '10px', marginTop: '25px' }}>Cloud Saves (Google / Dunhas Account)</h4>
          <p style={{ color: '#8c8270', fontSize: '0.9em', marginBottom: '12px' }}>
            Sign in with Google via auth.dunhas.com to save and sync your .build files across devices.
          </p>
          {dunhasLoading ? (
            <div style={{ color: '#fff', fontSize: '0.95em', padding: '10px 0' }}>Updating Google session...</div>
          ) : dunhasUser ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '15px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#fff', fontSize: '0.95em' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#4caf50' }}></span>
                  Signed in as <strong style={{ color: 'var(--text-gold)' }}>{dunhasUser.displayName || dunhasUser.email}</strong>
                </span>
                <button className="btn btn-secondary btn-sm" onClick={logoutDunhas}>Sign Out</button>
              </div>
              <button className="btn btn-gold" onClick={handleCloudSave} disabled={cloudBusy} style={{ width: '100%' }}>
                {cloudBusy ? 'Saving...' : 'Save Current Build to Cloud'}
              </button>
              {cloudBuilds.length > 0 && (
                <div style={{ maxHeight: '140px', overflowY: 'auto', background: '#141418', border: '1px solid #2d261e', borderRadius: '4px', padding: '6px' }}>
                  {cloudBuilds.map((entry) => (
                    <div key={entry.key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 6px', borderBottom: '1px solid #222', fontSize: '0.85em' }}>
                      <span style={{ color: '#dfc190', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginRight: '8px' }}>
                        {entry.data?.name || entry.key}
                      </span>
                      <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                        <button className="btn btn-secondary btn-sm" onClick={() => handleCloudLoad(entry.key)} disabled={cloudBusy}>Load</button>
                        <button className="btn btn-danger btn-sm" onClick={() => handleCloudDelete(entry.key)} disabled={cloudBusy}>×</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <button
              className="btn btn-primary"
              onClick={loginWithDunhas}
              style={{ width: '100%', marginBottom: '15px' }}
            >
              Sign In with Google (Dunhas Cloud)
            </button>
          )}

          <h4 style={{ color: 'var(--text-gold)', marginBottom: '10px', marginTop: '20px' }}>Path of Exile Integration</h4>
          <p style={{ color: '#8c8270', fontSize: '0.9em', marginBottom: '15px' }}>
            Link your Path of Exile account to sync and upload your builds directly to your profile.
          </p>
          {poeLoading ? (
            <div style={{ color: '#fff', fontSize: '0.95em', padding: '10px 0', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span className="spinner"></span> Waiting for authentication...
            </div>
          ) : poeUser ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#fff', fontSize: '0.95em' }}>
                <span style={{ display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#4caf50' }}></span>
                Linked Account: <strong style={{ color: 'var(--text-gold)' }}>{poeUser.name}</strong>
              </div>
              <button 
                className="btn btn-secondary" 
                onClick={logoutPoE}
                style={{ width: '100%' }}
              >
                Disconnect Account
              </button>
            </div>
          ) : (
            <button 
              className="btn btn-primary" 
              onClick={loginWithPoE}
              style={{ width: '100%' }}
            >
              Connect PoE Account
            </button>
          )}

          <h4 style={{ color: 'var(--text-gold)', marginBottom: '10px', marginTop: '25px' }}>Developer Database CLI</h4>
          <p style={{ color: '#8c8270', fontSize: '0.9em', marginBottom: '10px' }}>
            To update the local JSON database files, run these Node scripts in the project directory:
          </p>
          <div style={{ backgroundColor: '#1a1a1a', padding: '10px', borderRadius: '4px', fontFamily: 'monospace', fontSize: '0.85em', color: '#ccc', lineHeight: '1.6' }}>
            <div>npm run update-tree <span style={{ color: '#666' }}># passive tree mapping</span></div>
            <div>npm run update-gems <span style={{ color: '#666' }}># skill/support gems</span></div>
            <div>npm run update-uniques <span style={{ color: '#666' }}># unique items dataset</span></div>
          </div>
        </div>

        <div className="modal-buttons" style={{ marginTop: '30px' }}>
          <button className="btn btn-primary" onClick={onClose}>Close</button>
        </div>
        <div className="modal-border-bottom"></div>
      </div>
    </div>
  );
}
