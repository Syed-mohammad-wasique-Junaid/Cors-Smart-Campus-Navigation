# Project Progress

Campus Wayfinder · CORS Hackathon 2026, Smart Campus Navigation
Status as of 30 December 2026

Update this file in the same commit as every code change.

## Change log (newest first)

"Claude + Syed" means prepared by Claude, then applied and committed by Syed.

| Date | Phase | What was done | Done by | How it was checked | On GitHub |
|---|---|---|---|---|---|
| 30 Dec 2026 | 3 | Added a voice greeter that asks for a destination, with typing as fallback | Claude + Syed | 19 of 19 tests; typed input checked in headless browser; microphone test pending | Branch ui-polish |
| 30 Dec 2026 | 3 | Rewrote the README, added animations and one-tap destinations | Claude + Syed | 19 of 19 tests; headless browser | Branch ui-polish |
| 27 Dec 2026 | 3 | Kept RNSIT routes inside campus, showed closed paths in red, fixed saving of offline routes | Claude + Syed | 19 of 19 tests; closure and detour checked in headless browser; campus and offline retest pending | Branch qr-voice-admin |
| 27 Dec 2026 | 3 | Voice guidance reads one step at a time and advances at each checkpoint | Claude + Syed | Headless browser with simulated location; phone walk pending | Branch qr-voice-admin |
| 27 Dec 2026 | 3 | Added QR start-point posters, spoken directions and a path closing screen | Claude + Syed | 19 of 19 tests; headless browser; path closing tried on laptop; phone test pending | Branch qr-voice-admin |
| 27 Dec 2026 | 3 | Added accuracy test screen and offline mode (saving planned routes was faulty, fixed above) | Claude + Syed | 19 of 19 tests; headless browser; phone test pending | Merged (#4) |
| 27 Dec 2026 | 2 | Drew the chosen route on the map with Start and Destination markers | Claude + Syed | 19 of 19 tests | Merged (#3) |
| 27 Dec 2026 | 2 | Redesigned the interface for clarity and phone screens | Claude + Syed | 19 of 19 tests; headless browser | Merged (#3) |
| 27 Dec 2026 | 2 | Replaced sample RNSIT outdoor paths with OpenStreetMap data | Claude + Syed | Map checked on laptop; campus walk pending | Merged (#3) |
| 27 Dec 2026 | 2 | Fixed blocked map tiles by sending the site address as referrer | Claude + Syed | Map checked in browser | Merged (#3) |
| 26 Dec 2026 | 2 | Added campus picker, per-college search, routing and map, and an OpenStreetMap import tool; imported IIT Tirupati and RNSIT | Claude + Syed | 19 of 19 tests; IIT Tirupati map checked on laptop | Merged (#3) |
| 26 Dec 2026 | 2 | Moved each college's data into its own file and rejected duplicate IDs | Claude + Syed | 16 of 16 tests; data matched the old RNSIT data | Merged (#2) |
| 26 Dec 2026 | 1 | Fixed vulnerable packages, protected path closures, rate limited scans, added `.env.example`, removed outdated documents | Claude + Syed | 14 of 14 tests; 0 vulnerabilities | Merged (#1) |

## Status by phase

### Phase 1: Fixes (done)
- [x] Update vulnerable packages
- [x] Protect path closures and limit scans
- [x] Remove outdated documents
- [x] Add `.env.example`

### Phase 2: Support many colleges
- [x] Separate data file for each college
- [x] Campus picker
- [x] Search, routing and map work per college
- [x] Import tool for OpenStreetMap buildings and paths
- [x] Demonstrated with RNSIT and IIT Tirupati
- [ ] Editor for adding rooms and QR points
- [ ] Keep routes inside campus for IIT Tirupati and future colleges

### Phase 3: Features
- [x] Route drawn on the map
- [x] Accuracy test screen
- [x] Offline mode (needs retest)
- [x] QR start-point posters (needs real address and campus check)
- [x] Step-by-step voice guidance (needs phone walk)
- [x] Path closing screen (closures reset when the server restarts)
- [x] Routes kept inside the RNSIT boundary (boundary is an estimate)
- [ ] Photo-guided indoor directions

### Phase 4: Real data and CORS
- [ ] CORS access: login and password received; host, port and mountpoint still needed
- [ ] Walk RNSIT and confirm paths, main gate, boundary and CSE block
- [ ] Survey real indoor data for one route (current rooms are sample data)
- [ ] Record accuracy with and without CORS correction
- [ ] Ask whether a software-only approach can get full marks

### Phase 5: Testing and submission
- [ ] Deploy with HTTPS
- [ ] Test on real phones
- [ ] Technical report and validation results
- [x] README update
- [ ] Demo video or presentation, if asked
- [ ] Confirm the submission deadline
