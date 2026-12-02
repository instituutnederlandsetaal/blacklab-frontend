# Static Files

::: details Location
<FileTree hl=10-14>
<!-- @include: ../example_customization_folder_layout.txt -->
</FileTree>
:::

The `/static` directory is for any files you want to make available to the browser/client, any custom JS, CSS, fonts, logos, etc.
Urls are mapped to `/${context_url:blacklab-frontend}/${corpus_id}/static/`  
For example `/blacklab-frontend/MyCorpus/static/path/to/my.file`.

Store `.inc` templates in the sibling `pages/` directory. The static route returns 404 for these files. See [Help, About and custom pages](/customizing_the_interface/help_and_about).
