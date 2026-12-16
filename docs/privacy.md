# Privacy review for an Indian civic deployment

This DPDP Act 2023 planning checklist records engineering decisions and open review questions. It is not a legal assessment or a claim of compliance.

## Implemented safeguards to verify in staging

- [x] Password hashes stay out of profile responses. Only operator provisioning grants admin access.
- [x] Public analytics exclude names, emails, user IDs, descriptions, exact report points, tracking IDs, notes and evidence.
- [x] Anonymous reports retain an internal account link for history and alerts. The complaint response omits the owner and anonymous citizen actions omit the audit actor. Administrators still have a separate account directory. This is pseudonymity.
- [x] Photos are decoded and re-encoded without EXIF. Downloads require scoped report access and use short-lived links. Visible faces, signs and house numbers can still identify people.

## Before collecting real data

- [ ] Identify the responsible authority, approved purposes and applicable legal basis. Have counsel review current requirements, children's data, notices, accessible languages and grievance contacts.
- [ ] Provide collection notices, choices, consent records and withdrawal where applicable. Establish identity checks and workflows for access, correction, deletion and grievances.
- [ ] Set retention periods for accounts, reports, logs, backups, abandoned uploads and evidence. Test deletion in MongoDB and Cloudinary.
- [ ] Review vendors, access boundaries, processing agreements, geographic transfers, tile requests, backups and breach response. Limit operator access and rotate secrets.
- [ ] Assess inference through small wards, repeated filters, timestamps, duplicate searches and image content. Set jurisdiction-specific suppression thresholds and review abuse monitoring.
- [ ] Verify account ownership before staff promotion and introduce stronger staff authentication. Review administrative actions, session revocation and logging with the deploying authority.
