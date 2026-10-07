import re

canvas_panel_path = r"c:\DEV WORKSPACE\Projetos\Zavorth\src\ai-gateway\app\(zavorthControl)\control\zavorth-control\components\ZavorthControlCanvasPanel.tsx"

with open(canvas_panel_path, 'r', encoding='utf-8') as f:
    code = f.read()

# 1. State: add mobileDeviceModel and customColorHex
old_state = "const [viewportDevice, setViewportDevice] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');"
new_state = """const [viewportDevice, setViewportDevice] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  type MobileDeviceModel = 'iphone-17-pro' | 'galaxy-s26-ultra' | 'xiaomi-15-pro';
  const [mobileDeviceModel, setMobileDeviceModel] = useState<MobileDeviceModel>('iphone-17-pro');
  const [customColorHex, setCustomColorHex] = useState<string>('#5b7553');"""

if old_state in code and 'mobileDeviceModel' not in code:
    code = code.replace(old_state, new_state)

# 2. Replace emoji link 🔗 with <ShareLinkIcon />
old_share_btn = """                <button
                  type="button"
                  className="zv-btn zv-btn--xs zv-btn--claude-share"
                  onClick={handleShareLink}
                  title="Share Prototype Link"
                  aria-label="Share Prototype Link"
                >
                  <span className="zv-btn-icon">🔗</span>
                  <span>Share Link</span>
                </button>"""

new_share_btn = """                <button
                  type="button"
                  className="zv-btn zv-btn--xs zv-btn--claude-share"
                  onClick={handleShareLink}
                  title="Share Prototype Link"
                  aria-label="Share Prototype Link"
                >
                  <span className="zv-btn-icon"><ShareLinkIcon /></span>
                  <span>Share Link</span>
                </button>"""

if old_share_btn in code:
    code = code.replace(old_share_btn, new_share_btn)

# 3. Add 2026 Flagship hardware selector in device bar
old_device_bar = """                  <button
                    type="button"
                    className={`zv-viewport-btn ${viewportDevice === 'mobile' ? 'zv-viewport-btn--active' : ''}`}
                    onClick={() => setViewportDevice('mobile')}
                    aria-label={t('studio.viewport.mobile', 'Mobile 375px')}
                    title={t('studio.viewport.mobile', 'Mobile 375px')}
                  >
                    <MobileIcon />
                    <span>Mobile (375px)</span>
                  </button>
                </div>"""

new_device_bar = """                  <button
                    type="button"
                    className={`zv-viewport-btn ${viewportDevice === 'mobile' ? 'zv-viewport-btn--active' : ''}`}
                    onClick={() => setViewportDevice('mobile')}
                    aria-label={t('studio.viewport.mobile', 'Mobile 375px')}
                    title={t('studio.viewport.mobile', 'Mobile 375px')}
                  >
                    <MobileIcon />
                    <span>Mobile (375px)</span>
                  </button>
                </div>
              )}

              {effectiveArtboardLayout === '1-up' && viewportDevice === 'mobile' && (
                <div className="zv-canvas-flagship-selector" role="radiogroup" aria-label="2026 Flagship Hardware Model">
                  <button
                    type="button"
                    className={`zv-flagship-btn ${mobileDeviceModel === 'iphone-17-pro' ? 'zv-flagship-btn--active' : ''}`}
                    onClick={() => setMobileDeviceModel('iphone-17-pro')}
                    title="Apple iPhone 17 Pro / Air (2026)"
                  >
                    iPhone 17 Pro
                  </button>
                  <button
                    type="button"
                    className={`zv-flagship-btn ${mobileDeviceModel === 'galaxy-s26-ultra' ? 'zv-flagship-btn--active' : ''}`}
                    onClick={() => setMobileDeviceModel('galaxy-s26-ultra')}
                    title="Samsung Galaxy S26 Ultra (2026)"
                  >
                    Galaxy S26 Ultra
                  </button>
                  <button
                    type="button"
                    className={`zv-flagship-btn ${mobileDeviceModel === 'xiaomi-15-pro' ? 'zv-flagship-btn--active' : ''}`}
                    onClick={() => setMobileDeviceModel('xiaomi-15-pro')}
                    title="Xiaomi 15 Pro (2026)"
                  >
                    Xiaomi 15 Pro
                  </button>
                </div>"""

if old_device_bar in code and 'zv-canvas-flagship-selector' not in code:
    code = code.replace(old_device_bar, new_device_bar, 1)

# 4. Device frames rendering for iPhone 17, Galaxy S26, Xiaomi 15
old_mobile_frame = """                          {effectiveArtboardLayout === '1-up' && viewportDevice === 'mobile' ? (
                            <div className="zv-device-frame zv-device-frame--mobile">
                              <div className={`zv-iphone-header ${isDarkMode ? 'zv-iphone-header--dark' : 'zv-iphone-header--light'}`}>
                                <span className="zv-iphone-time">9:41</span>
                                <div className="zv-iphone-dynamic-island" />
                                <div className="zv-iphone-status-icons">
                                  <span>●●●●</span>
                                  <span>☵</span>
                                  <span>■■</span>
                                </div>
                              </div>
                              <div className="zv-iphone-body">
                                <iframe
                                  className="zv-canvas-variant-iframe zv-claude-prototype-iframe"
                                  title={`Preview ${variant.label || variant.name || variant.id}`}
                                  sandbox={variant.previewUrl || previewUrl ? 'allow-scripts allow-same-origin' : 'allow-scripts'}
                                  src={variant.previewUrl || previewUrl || undefined}
                                  srcDoc={(!variant.previewUrl && !previewUrl) ? (controlledCodeContent || buildMeditationAppHtml(activeThemeKey, headingSizePercent, bodySizePercent, activeFontKey, isDarkMode)) : undefined}
                                />
                              </div>
                              <div className="zv-iphone-home-indicator" />
                            </div>"""

new_mobile_frame = """                          {effectiveArtboardLayout === '1-up' && viewportDevice === 'mobile' ? (
                            <div className={`zv-device-frame zv-device-frame--mobile zv-device-frame--${mobileDeviceModel}`}>
                              {mobileDeviceModel === 'iphone-17-pro' && (
                                <div className={`zv-iphone-header ${isDarkMode ? 'zv-iphone-header--dark' : 'zv-iphone-header--light'}`}>
                                  <span className="zv-iphone-time">9:41</span>
                                  <div className="zv-iphone-dynamic-island zv-iphone-dynamic-island--17" />
                                  <div className="zv-iphone-status-icons">
                                    <svg width="14" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M5 12.55a11 11 0 0 1 14.08 0M1.42 9a16 16 0 0 1 21.16 0M8.53 16.11a6 6 0 0 1 6.95 0M12 20h.01"/></svg>
                                    <svg width="15" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="7" width="16" height="10" rx="2"/><line x1="22" y1="11" x2="22" y2="13"/></svg>
                                  </div>
                                </div>
                              )}
                              {mobileDeviceModel === 'galaxy-s26-ultra' && (
                                <div className={`zv-samsung-header ${isDarkMode ? 'zv-iphone-header--dark' : 'zv-iphone-header--light'}`}>
                                  <span className="zv-samsung-time">10:08</span>
                                  <div className="zv-samsung-punch-hole" />
                                  <div className="zv-samsung-status-icons">
                                    <span>5G</span>
                                    <svg width="14" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M5 12.55a11 11 0 0 1 14.08 0M8.53 16.11a6 6 0 0 1 6.95 0M12 20h.01"/></svg>
                                    <svg width="15" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="7" width="16" height="10" rx="2"/><line x1="22" y1="11" x2="22" y2="13"/></svg>
                                  </div>
                                </div>
                              )}
                              {mobileDeviceModel === 'xiaomi-15-pro' && (
                                <div className={`zv-xiaomi-header ${isDarkMode ? 'zv-iphone-header--dark' : 'zv-iphone-header--light'}`}>
                                  <span className="zv-xiaomi-time">12:00</span>
                                  <div className="zv-xiaomi-punch-hole" />
                                  <div className="zv-xiaomi-status-icons">
                                    <svg width="14" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M5 12.55a11 11 0 0 1 14.08 0M1.42 9a16 16 0 0 1 21.16 0M12 20h.01"/></svg>
                                    <svg width="15" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="7" width="16" height="10" rx="2"/><line x1="22" y1="11" x2="22" y2="13"/></svg>
                                  </div>
                                </div>
                              )}
                              <div className="zv-iphone-body">
                                <iframe
                                  className="zv-canvas-variant-iframe zv-claude-prototype-iframe"
                                  title={`Preview ${variant.label || variant.name || variant.id}`}
                                  sandbox={variant.previewUrl || previewUrl ? 'allow-scripts allow-same-origin' : 'allow-scripts'}
                                  src={variant.previewUrl || previewUrl || undefined}
                                  srcDoc={(!variant.previewUrl && !previewUrl) ? (controlledCodeContent || buildMeditationAppHtml(activeThemeKey, headingSizePercent, bodySizePercent, activeFontKey, isDarkMode, customColorHex)) : undefined}
                                />
                              </div>
                              {mobileDeviceModel === 'iphone-17-pro' && <div className="zv-iphone-home-indicator" />}
                              {mobileDeviceModel === 'galaxy-s26-ultra' && <div className="zv-samsung-gesture-bar" />}
                              {mobileDeviceModel === 'xiaomi-15-pro' && <div className="zv-xiaomi-gesture-bar" />}
                            </div>"""

if old_mobile_frame in code:
    code = code.replace(old_mobile_frame, new_mobile_frame)

# 5. Fix 3-up variant srcDoc rendering
old_3up_srcdoc = """srcDoc={controlledCodeContent || (index === 1 ? buildPackFeedHtml(activeThemeKey, headingSizePercent, bodySizePercent, activeFontKey, isDarkMode) : buildMeditationAppHtml(activeThemeKey, headingSizePercent, bodySizePercent, activeFontKey, isDarkMode))}"""
new_3up_srcdoc = """srcDoc={controlledCodeContent || (index === 0 ? buildMeditationAppHtml(activeThemeKey, headingSizePercent, bodySizePercent, activeFontKey, isDarkMode, customColorHex) : index === 1 ? buildSonicRadarHtml(activeThemeKey, headingSizePercent, bodySizePercent, activeFontKey, isDarkMode, customColorHex) : buildZenTimerHtml(activeThemeKey, headingSizePercent, bodySizePercent, activeFontKey, isDarkMode, customColorHex))}"""

if old_3up_srcdoc in code:
    code = code.replace(old_3up_srcdoc, new_3up_srcdoc)

# 6. Replace emoji theme toggle with SunIcon / MoonIcon
old_theme_btn = """                      <button
                        type="button"
                        className={`zv-tweaks-theme-toggle ${isDarkMode ? 'zv-tweaks-theme-toggle--dark' : ''}`}
                        onClick={() => {
                          const next = !isDarkMode;
                          setIsDarkMode(next);
                          handleTweakToken('color-scheme', next ? 'dark' : 'light');
                        }}
                        title={isDarkMode ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
                        aria-label="Toggle Light/Dark Theme"
                      >
                        {isDarkMode ? '🌙 Dark' : '☀️ Light'}
                      </button>"""

new_theme_btn = """                      <button
                        type="button"
                        className={`zv-tweaks-theme-toggle ${isDarkMode ? 'zv-tweaks-theme-toggle--dark' : ''}`}
                        onClick={() => {
                          const next = !isDarkMode;
                          setIsDarkMode(next);
                          handleTweakToken('color-scheme', next ? 'dark' : 'light');
                        }}
                        title={isDarkMode ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
                        aria-label="Toggle Light/Dark Theme"
                      >
                        <span className="zv-tweaks-theme-icon">{isDarkMode ? <MoonIcon /> : <SunIcon />}</span>
                        <span>{isDarkMode ? 'Dark' : 'Light'}</span>
                      </button>"""

if old_theme_btn in code:
    code = code.replace(old_theme_btn, new_theme_btn)

# 7. Add Dynamic Custom Color Picker in Tweaks
old_swatches_block_end = """                      </div>
                    </div>

                    {/* Typography Family Pills */}"""

new_swatches_block_end = """                      </div>
                      <div className="zv-tweak-custom-picker-row">
                        <label className="zv-tweak-custom-color-label" title="Pick Any Dynamic Color">
                          <input
                            type="color"
                            value={customColorHex}
                            onChange={(e) => {
                              const hex = e.target.value;
                              setCustomColorHex(hex);
                              setActiveThemeKey('custom');
                              handleTweakToken('--zv-theme-palette', 'custom');
                              handleTweakToken('--zv-color-accent', hex);
                              handleTweakToken('--zv-color-primary', hex);
                              handleTweakToken('color', hex);
                            }}
                            className="zv-tweak-color-input"
                            aria-label="Dynamic Brand Color Picker"
                          />
                          <span className="zv-tweak-custom-color-badge">Custom Dynamic: {customColorHex}</span>
                        </label>
                      </div>
                    </div>

                    {/* Typography Family Pills */}"""

if old_swatches_block_end in code and 'zv-tweak-custom-picker-row' not in code:
    code = code.replace(old_swatches_block_end, new_swatches_block_end)

with open(canvas_panel_path, 'w', encoding='utf-8') as f:
    f.write(code)

print("Canvas panel updated with 2026 flagships, dynamic tweaks and SVG iconography.")
