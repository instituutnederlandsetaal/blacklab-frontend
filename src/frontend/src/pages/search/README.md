# Page state, URLs, and history

The search URL identifies the submitted query, selected view, and result controls. The mounted search page owns these along with its form draft and query history.

```text
editable form ──submit──> submitted search ─┐
result controls ────────> result stores ────┼──> API request
view tabs ─────────────> selected view ────┤
                                         └──> URL ──> saved history
initial load / Back / Forward / saved search ──> restore application state
```

| State                                                | Owner                                       | Changes                                    |
| ---------------------------------------------------- | ------------------------------------------- | ------------------------------------------ |
| Editable draft                                       | Form runtime                                | Editing, submission, form restoration      |
| Submitted query                                      | `createSubmittedSearch()`                   | Submit, reset, incoming search             |
| Selected view                                        | Results instance (views)                    | Tab selection, submission, incoming search |
| Preferred page size                                  | Results instance (persisted preference)     | User preference                            |
| Global result controls                               | Results instance (global controls)          | Controls, incoming search                  |
| Each view's selection, grouping, sort, display state | Results instance (views)                    | Controls, submission, incoming search      |
| Expanded request range                               | Pure derivation of selection and preference | Never stored or serialized                 |
| Unknown URL parameters and hash                      | Search navigation                           | Preserved from incoming search             |

`SearchPage.vue` creates the state after the corpus loads. The form runtime holds the editable draft. `model/form/search-form-session.ts` handles submission and restores the draft from the submitted snapshot. Results requests derive from the submitted snapshot, corpus and selected view controls through `results.parameters`.

## State transitions

Each controller’s `collect` method emits query values and returns any summaries. The form runtime caches these values, summaries and issues together. Editing a field or changing a dependency such as a translated label invalidates that field’s cache. Tab badges, inline feedback and submission reuse it. The live filter overview reads fields that declare `filter` or `searchfield` and uses the effective values for totals.

Controllers check their own inputs during collection. Throwing a `FieldError` omits the input and identifies the field for inline feedback, including the owning field of an embedded editor. Errors block submission. A `FieldError` with severity `warning` lets the user continue. Disabled fields retain their drafts and feedback until the override is cleared. The form target checks the combined parameters with applicable overrides. Result presets and persistence run when creating a submission.

Field codecs preserve structurally valid active drafts, including invalid values. A failed submission leaves the previous URL, results and history intact. A child field identifier must still resolve to a controller to decode its payload.

- **Submit:** snapshot the compiled parameters and encoded fields, apply the result presets, select the target view, and reset every view to the first preferred page. Later edits leave that snapshot intact. Requests and URLs use the current view controls for grouping, sorting, and scoring where the view owns them.
- **Result control or tab change:** update the relevant store immediately. Switching views retains each view's selection. Requests derive from the selected view, and search navigation updates the URL afterward.
- **Initial load, browser navigation, or saved-search loading:** decode query and result settings synchronously, reset all views to defaults, then hydrate only the matched view. Restore the editable form asynchronously without replacing result controls. The form accepts edits once its configured scripts and draft restoration have settled.
- **Reset:** clear the submitted query and selected view and reset the form and result views.
- **Form runtime replacement:** restore the new form from the submitted search, preserving result settings. Changes to the submitted search, corpus, or runtime can supersede a restoration while the before-state-loaded hook runs.
- **Corpus change:** unmount the old page, then create a fresh search session and load the saved history for the new corpus.

Eligibility belongs to the view. Every registered view stays selectable. A collocation query with `docs` selected displays the inactive-view message and makes no documents request.

## Collocation queries

For regular searches the view owns grouping and snippet context. For collocations, `group` defines the collocate and `context` defines the search window. Both belong to the submitted query and its history identity, including when opening a `viewgroup`. The form presets `scorertype` from the scoring method selector and may preset `sort`. Opening a link also restores the selector from `scorertype`. The hits view owns those controls even when a link opens the inactive documents tab.

The keyword and collocate editors each offer Simple, Extended and Expert modes. Extended combines the selected annotations across tabs. Leaving the collocate pattern blank omits `collpatt` and counts all tokens in the selected context.

Restoration selects a form by `colltype` and opens `patt` and `collpatt` in its Expert editors unless the link includes editor state. It compiles the fields once, keeps their summaries for history and compares the target’s overridable parameters with the submitted query. Differences such as compound groups disable the corresponding fields and override their outputs until cleared. Submission saves any editor state the final query cannot reproduce, so clearing an override after reloading reveals the same draft.

The search session checks the effective query before replacing the current results. The context editor starts at five tokens on each side. With both distances at zero or no usable window, the form omits `context` and leaves the default to BlackLab. Links without a window reopen with both distances at zero.

## Pagination

A selection is `(first, number)`, with a nonnegative offset and positive count. For preferred page size `p`, the request starts at `floor(first / p) * p` and ends at `ceil((first + number) / p) * p`. The URL serializes the selection, never this expanded range.

An ordinary page satisfies `first % oldPreference === 0 && number === oldPreference`. Changing the preference moves that page to `floor(first / newPreference) * newPreference` with the new count. Other selections retain their bounds; no separate provenance flag is needed.

| Action                                   | Stored selection afterward          | Expanded request      |
| ---------------------------------------- | ----------------------------------- | --------------------- |
| Hydrate `(45,30)`, preference `20`       | `(45,30)`                           | `(40,40)`             |
| Ordinary `(40,20)`, preference `20 → 50` | `(0,50)`                            | `(0,50)`              |
| Custom `(45,30)`, preference `20 → 50`   | `(45,30)`                           | `(0,100)`             |
| Switch views                             | Each retains its selection          | Selected view's range |
| Submit new search                        | Every view becomes `(0,preference)` | First page            |

Each `ResultView` receives the persisted page-size preference from its results instance. Each view exposes `selectedRange` for its stored selection and `expandedRequestRange` for requests. Reset uses the same current preference.

Missing URL counts use the preference at hydration time. The preference is never imported from a URL. `model/results/pagination.ts` contains the range derivations, shared by view requests and preference changes.

## URL and history boundary

`url/search-query.ts` owns the link format used by the search page and history replay. `url/search-navigation.ts` reads the route when the page mounts and on successful navigation. It subscribes to edits after applying the incoming query so opening a bookmark preserves its spelling and fragment. A link that requests sampling without a seed gets its generated seed through a history replacement.

Only the mounted page publishes edits. A result change can update the address while a user types in the form. A Back, Forward or saved-search navigation restores the submitted draft and resets inactive views. Result rows build article links with `shared/url/article-link.ts`. The reader handles navigation in `pages/article/article-navigation.ts`.

The reader recognizes v4 links that used the `interface` parameter. A single-word Simple search and a Frequency list with a supported annotation can reopen in their original forms. Other raw patterns can open in the Expert field. The examples in `test/url/v4-search.test.ts` exercise editing and resubmitting those drafts.

After a submitted search or result edit changes the URL, the search page saves the URL and its summary in the active corpus’s localStorage history. Selecting Search in History replays the saved query in that corpus and restores its draft, even if the URL is already current. Older entries can contain a link imported from another corpus. Copy as link and Download as file retain the original URL, which opens directly in its source corpus.

The browser smoke suite submits a Simple and an Extended search. It compares the History dialog with the URLs and summaries in localStorage before and after reload, then checks the exact URL and editable form each entry restores. It also exercises Back/Forward, ordinary and custom pagination, preference persistence, tab selection and collocations against BlackLab. Unit tests cover range invariants, URL normalization, snapshot isolation, and restoration while corpus scripts load.
