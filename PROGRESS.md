# Project Progress

Update this file in the same commit as every code change.

## Change log
| 27 Dec 2026 | 2 | Redesigned the interface for clarity and phones | Prepared by Claude, committed by Syed | 19 of 19 tests; team browser check pending |

| 27 Dec 2026 | 2 | Replaced sample RNSIT outdoor paths with OpenStreetMap data | Prepared by Claude, committed by Syed | 19 of 19 tests; campus check pending |

| 27 Dec 2026 | 2 | Fixed blocked map tiles by sending the site address as referrer | Syed, with Claude | Map check pending |

| Date | Phase | What was done | Done by | How it was checked |
|---|---|---|---|---|
| 27 Dec 2026 | 3 | Added accuracy test screen and offline mode | Prepared by Claude, committed by Syed | Automated and headless browser checks; phone test pending |
| 26 Dec 2026 | 2 | Added campus picker, per-college search, routing and map, and an OpenStreetMap import tool | Prepared by Claude, committed by Syed | 19 of 19 tests; team browser test pending |
| 26 Dec 2026 | 2 | Moved each college's data into its own file in `backend/src/data/campuses/` and added a loader that rejects duplicate IDs | Prepared by Claude, committed by Syed | 16 of 16 tests; merged data matches the old RNSIT data |
| 26 Dec 2026 | 1 | Fixed vulnerable packages, protected path closures, rate limited scans, added `.env.example`, removed outdated documents | Prepared by Claude, committed by Syed | 14 of 14 tests; 0 vulnerabilities |

## Status by phase

### Phase 1: Fixes
- [x] Update vulnerable packages
- [x] Protect path closures and limit scans
- [x] Remove outdated documents
- [x] Add `.env.example`

### Phase 2: Support many colleges
- [x] Separate data file for each college
- [x] Campus picker
- [x] Make search, routing and map work per college (needs browser testing)
- [x] Tool to import buildings and paths from OpenStreetMap (needs a real import)
- [ ] Editor for adding rooms and QR points
- [ ] Prove it with RNSIT and one other college

### Phase 3: Real data and CORS
- [ ] Complete CORS network registration (to confirm)
- [ ] Survey real campus data for one test site
- [ ] Use actual CORS data
- [ ] Compare accuracy with and without correction
- [ ] Ask whether a software-only approach can get full marks

### Phase 4: Testing and submission
- [ ] Deploy with HTTPS
- [ ] Test on real phones and handle weak Wi-Fi
- [ ] Technical report and validation results
- [ ] README update
- [ ] Demo video or presentation, if asked
- [ ] Confirm the submission deadline
