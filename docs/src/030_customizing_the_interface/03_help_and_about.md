# Help, About and custom pages

::: details Location
<FileTree hl=4-7>
<!-- @include: ./example_customization_folder_layout.txt -->
</FileTree>
:::

::: warning Location has changed!
In version **5.1.0** and up, page files must be placed under `pages/` in your corpus' customization directory.
The old location (at the root - e.g. _myCorpus/help.inc_) will continue to work for the **help** and **about** pages. Custom pages must be placed under the `pages/` subdirectory.
:::

---

You can customize the contents of your corpus's **help** and **about** pages, and even add **additional custom pages**.
Do this by placing the corresponding `*.inc` files under the `pages/` subdirectory in your corpus' customization directory.

### Urls

In the browser, pages are available under the following urls:
| Page | File location | URL | Legacy URL |
| Help | `MyCorpus/pages/help.inc` | `/MyCorpus/pages/help` | `/MyCorpus/help/` |
| About | `MyCorpus/pages/about.inc` | `/MyCorpus/pages/about` | `/MyCorpus/about/` |
| Custom | `MyCorpus/pages/<name>.inc` | `/MyCorpus/pages/<name>` | - |

#### Global pages

Pages can also be available without being tied to a specific corpus. These are referred to as **global pages** and are typically used for site-wide information that is not specific to any single corpus.
You can do this by placing them under the `default/` subdirectory instead of in your own corpus' customization directory.
It will make the pages available under the top-level urls, for example:
| Page | File location | URL |
| Help | `default/pages/help.inc` | `/pages/help` |
| About | `default/pages/about.inc` | `/pages/about` |
| Custom | `default/pages/<name>.inc` | `/pages/<name>` |

### Syntax

They are written as HTML, but you can also use [Apache Velocity](https://velocity.apache.org/) expression within. and are rendered by the frontend with the standard site header and footer.

### Variables and utils

There's some standard variables available in the page templates, such as the name of the corpus (`$displayName`) and various utility methods (`$util.method()`).
For the full list, see the [available variables and utils](#available-variables-and-utils) section below.

::: details Available variables and utils ([full file](@github:/src/main/java/nl/inl/corpuswebsite/BaseResponse.java))
<<< @/../../src/main/java/nl/inl/corpuswebsite/BaseResponse.java#docsvelocitytemplatemodel
:::
