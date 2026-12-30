# Accessibility audit

Scope: every route with a `page.tsx` under `src/app`, plus the two route handlers, checked from the code on branch `feat/full-improvements-2` (FEAT-005).

## How each column was checked

- **h1 present once**: count of `<h1>` on the rendered path. Pages whose h1 sits in a client form are counted through that form.
- **Heading order**: heading levels in document order. No level may be skipped, and an h2 must follow an h1.
- **Form labels**: every visible input, select, and textarea has a `<label htmlFor>`, a wrapping label, or `aria-label`. Hidden inputs are excluded.
- **Keyboard focus order**: DOM order follows visual order in the code. Focus order was not tested in a browser, so every row says "Not verified in a browser" for this column.
- **Colour contrast**: checked by hand against the tokens in `src/app/globals.css` and the Tailwind palette classes used in the code. Ratios use WCAG relative luminance on the page background `#e9eaec` (`--primary`) unless noted. Text needs 4.5:1 (normal) or 3:1 (large or bold 18.66px+).
- **Automated**: axe-core runs in jsdom on the forms and empty states in `tests/a11y-forms.test.tsx` (colour contrast disabled). It reports no serious or critical violations for those components.

## Colour ratios used

| Pair | Ratio | Result |
| --- | --- | --- |
| `--text-primary` #1a1a1a on `--card-bg` #f7f8fa | 16.4:1 | Pass |
| `--text-secondary` #525b68 on `--primary` #e9eaec | 5.7:1 | Pass |
| `--text-secondary` #525b68 on `--card-bg` #f7f8fa | 6.5:1 | Pass |
| `--error` #8a4a58 on `--primary` #e9eaec | 5.4:1 | Pass |
| white on `--accent` #4a5568 | 7.5:1 | Pass |
| `text-teal-400` #2dd4bf on #e9eaec | 1.6:1 | Fail |
| `text-teal-300` #5eead4 on #e9eaec | 1.2:1 | Fail |
| `text-gray-300` #d1d5db on #e9eaec | 1.2:1 | Fail |
| `text-gray-400` #9ca3af on #e9eaec | 2.1:1 | Fail |
| `text-red-400` #f87171 on #e9eaec | 2.3:1 | Fail |
| white on `bg-teal-600` #0d9488 | 3.7:1 | Fail for normal text |
| `text-reaction-love` #a97e86 on `--card-bg` #f7f8fa | 3.3:1 | Fail for normal text |

The dark-theme classes (`text-teal-*`, `text-gray-*`, `text-red-400`) come from the auth and settings forms written before the light theme. They sit on the light page background, so these failures are real. Fixing them changes the look of those pages, so they are left for a decision (see Open items).

## Routes

| Route | h1 present once | Heading order | Form labels | Keyboard focus order | Colour contrast | Status |
| --- | --- | --- | --- | --- | --- | --- |
| `/` (`src/app/page.tsx`) | Yes (1) | Pass: h1, h2, h2 | No form on page | Not verified in a browser | Token classes only | Pass (code) |
| `/activity` | Yes (1) | Pass | No form | Not verified in a browser | Token classes only | Pass (code) |
| `/admin/reports` | Yes (1) | Pass | No form | Not verified in a browser | Token classes only | Pass (code) |
| `/auth/verified` | Yes (1) | Pass | No form | Not verified in a browser | Accent button 7.5:1 | Pass (code) |
| `/events` | Yes (1) | Pass: h1, h2, h2. Empty state (FEAT-005) has no heading and one link | CreateEventForm: all labelled | Not verified in a browser | Token classes only | Pass (code) |
| `/events/new` | Yes (1) | Pass | CreateEventForm: all labelled | Not verified in a browser | Token classes only | Pass (code) |
| `/events/[id]` | Yes (1) | Pass: h1, h2, h3 | All 3 visible controls labelled (sr-only labels); hidden inputs excluded | Not verified in a browser | Token classes only | Pass (code) |
| `/forgot-password` | Yes (1), in ForgotPasswordForm | Pass | Labelled | Not verified in a browser | Fail: teal heading 1.6:1, gray label 1.2:1, gray-400 text 2.1:1 | Contrast fail (open) |
| `/friend-of` | Yes (1). Two h1s exist in separate branches; one renders per request | Pass | PledgeForm labelled | Not verified in a browser | Token classes; legacy classes in PledgeForm not checked | Pass (code), contrast partly checked |
| `/friends` | Yes (1) | Pass: h1, h2 | FriendsSearch labelled | Not verified in a browser | Token classes only | Pass (code) |
| `/groups` | Yes (1), in GroupDirectory | Open: InvitationList renders its h2 "Invitations" above the page h1 | InvitationList has no inputs; GroupDirectory labelled | Not verified in a browser | Token classes only | Open: heading order |
| `/groups/browse` | Yes (1) | Pass: h1, h2 | 3 of 3 labelled | Not verified in a browser | Accent buttons 7.5:1 | Pass (code) |
| `/groups/new` | Yes (1), in NewGroupForm | Pass | NewGroupForm: 9 of 9 labelled | Not verified in a browser | Token classes only | Pass (code) |
| `/groups/[id]` | Yes (1) | Pass: h1, h2 | PostEditor textarea now has `aria-label` (FEAT-005 fix). Other forms labelled | Not verified in a browser | Token classes only | Pass (code) after fix |
| `/login` | Yes (1), in LoginForm | Pass | Email and password labelled | Not verified in a browser | Fail: teal heading 1.6:1, gray labels 1.2:1, gray-400 text 2.1:1 | Contrast fail (open) |
| `/messages` | Yes (1) | Pass: h1, h2. EmptyStates (FEAT-005) use one link each | No form | Not verified in a browser | Token classes only | Pass (code) |
| `/messages/[conversationId]` | Yes (1) | Pass | Message textarea labelled (sr-only) | Not verified in a browser | Token classes only | Pass (code) |
| `/photos` | Yes (1) | Pass | No form | Not verified in a browser | Token classes only | Pass (code) |
| `/profile` | Yes (1) | Pass: h1, h2 | ChooseHandleForm 1 of 1 labelled | Not verified in a browser | Fail: teal heading 1.6:1; gray-300 bio and gray-500 labels on the light page; dark card `bg-gray-900/50` | Contrast fail (open) |
| `/profile/edit` | Yes (1) | Pass: h1, h2 | ProfileEditForm 3 of 3, ChooseHandleForm 1 of 1 | Not verified in a browser | Token classes only | Pass (code) |
| `/register` | Yes (1), in RegisterForm | Pass | 4 of 4 labelled; handle hint linked with aria-describedby | Not verified in a browser | Fail: as for login | Contrast fail (open) |
| `/reset-password` | Yes (1), in ResetPasswordForm | Pass | 2 of 2 labelled | Not verified in a browser | Fail: teal heading, gray labels, red error 2.3:1 | Contrast fail (open) |
| `/saved` | Yes (1). Two h1s exist in separate branches; one renders per request | Pass | No form | Not verified in a browser | Token classes only | Pass (code) |
| `/search` | Yes (1) | Pass: h1, h2 | SearchForm labelled | Not verified in a browser | Token classes only | Pass (code) |
| `/settings` | Yes (1) | Pass: h1, h2 | DisplayNameForm, EmailForm, DeleteAccountForm: all labelled | Not verified in a browser | Fail: gray labels in the three forms, red `#settings-delete` heading 2.3:1 | Contrast fail (open) |
| `/trending` | Yes (1) | Pass | No form | Not verified in a browser | Token classes only | Pass (code) |
| `/auth/callback` (`route.ts`) | Not applicable: route handler, no page | Not applicable | Not applicable | Not applicable | Not applicable | Not applicable |
| `/settings/export` (`route.ts`) | Not applicable: route handler, no page | Not applicable | Not applicable | Not applicable | Not applicable | Not applicable |

## Fixes made in FEAT-005

- `src/app/groups/[id]/PostEditor.tsx`: the edit textarea had no label. Added `aria-label="Edit post"`. Nothing visible changes.
- `src/components/EmptyState.tsx`: new component. Its optional heading is an h2 that follows the page h1 on every surface it is used on, except `/groups` (see Open items).

## Open items

1. `/groups`: the Invitations panel renders above the page h1 "Public Groups". Before FEAT-005 it appeared only when invitations existed. Now it appears on every visit, because the empty state is shown. Moving the panel below the directory title fixes the order, but that changes the page layout. Decision needed.
2. Contrast on the light theme: the teal, gray, and red text classes in the login, register, forgot-password, reset-password, profile, and settings forms fail WCAG AA on `#e9eaec`. Fixing them means switching those forms to the theme tokens, which changes their look. Decision needed.
3. Keyboard focus order and the five empty states were not checked in a browser. Browser checks (sign-in, sign-up, settings, search, and the five empty states, keyboard only) are Not verified in a browser.
