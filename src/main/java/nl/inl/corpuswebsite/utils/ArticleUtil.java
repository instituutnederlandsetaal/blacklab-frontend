package nl.inl.corpuswebsite.utils;

import java.io.IOException;
import java.io.StringReader;
import java.util.Optional;
import java.util.logging.Logger;
import java.util.regex.Pattern;

import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.parsers.ParserConfigurationException;

import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.exception.ExceptionUtils;

import nl.inl.corpuswebsite.MainServlet;
import nl.inl.corpuswebsite.config.CorpusConfig;
import nl.inl.corpuswebsite.config.GlobalConfig;
import nl.inl.corpuswebsite.config.WebsiteConfig;
import nl.inl.corpuswebsite.config.GlobalConfig.Keys;

import org.w3c.dom.Document;
import org.xml.sax.InputSource;
import org.xml.sax.SAXException;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * <pre>
 * Collection of functions to retrieve document contents/metadata/xsl stylesheets from BlackLab and transform them
 * There is quite a bit of logic in handling pagination, as BlackLab has some peculiarities with values touching document boundaries.
 * This class is used by the ArticleResponse and ApiResponse classes.
 *
 * The functions require quite a bit of info due to some unfortunate design in the various info objects.
 * The CorpusConfig holds the data format of the corpus (tei, folia, etc.), which we need to resolve the correct stylesheet.
 * The GlobalConfig holds the directory where we can find these stylesheets.
 * The WebsiteConfig holds the page size of the corpus, which we need to calculate pagination.
 * The MainServlet hold our xslt cache.
 * </pre>
 */
public class ArticleUtil {
    private static final Logger logger = Logger.getLogger(ArticleUtil.class.getName());

    /** Detect source elements, ignoring the wrapper and highlights inserted by BlackLab. */
    private static final Pattern XML_TAG_PATTERN = Pattern.compile("<(?:[\\w.-]+:)?(?!(?:hl|blacklabResponse)(?=[\\s/>]))[\\w.-]+(?=[\\s/>])");
    private static final Pattern HIGHLIGHT_TAG_PATTERN = Pattern.compile("<hl(\\s[^<>]*?)?>");

    private final MainServlet servlet;
    private final HttpServletRequest request;
    private final HttpServletResponse response;

    public ArticleUtil(MainServlet servlet, HttpServletRequest request, HttpServletResponse response) {
        this.servlet = servlet;
        this.request = request;
        this.response = response;
    }

    public Result<String, HttpException> getDocumentMetadata(WebsiteConfig corpus, GlobalConfig config, String docId) {
        return new BlackLabApi(request, response, config)
                .getDocumentMetadata(corpus.getCorpusId().orElseThrow(), docId)
                .mapError(e -> {
                    // when blacklab returns 401, we need to return a 401 to the user (unauthorized - IE you can't do this unless you log in - please log in and try again)
                    // when blacklab returns 403, we need to also return 403, (forbidden - IE you're logged in, but you're still not allowed.)
                    if (e.getHttpStatusCode() == HttpServletResponse.SC_UNAUTHORIZED) return new HttpException(HttpServletResponse.SC_UNAUTHORIZED, "Please log in to view this document.");
                    if (e.getHttpStatusCode() == HttpServletResponse.SC_FORBIDDEN) return new HttpException(HttpServletResponse.SC_FORBIDDEN, "Administrator has restricted access to this document.");
                    else return new HttpException(e.getHttpStatusCode(), "An error occurred while retrieving document contents from BlackLab: \n" + e.getMessage());
                });
    }

    /**
     * Retrieve the document contents from BlackLab.
     * Network errors are caught and returned as a HttpException.
     * Permission errors are caught and returned as a HttpException.
     *
     * @param corpusConfig
     * @param config
     * @param docId
     * @param page
     * @return
     */
    private Result<String, HttpException> getDocumentContent(WebsiteConfig corpusConfig, CorpusConfig corpusMetadata, GlobalConfig config, String docId, PaginationInfo page) {
        // Search a different field than the one we're displaying content from?
        // (used for parallel corpora, where a query can return hits from a different field than the one that was searched,
        //  e.g. search the contents__en field using query rfield('the' -->nl _, 'nl') to find the Dutch translation of 'the')
        Optional<String> fieldToShow = getParameter("field", request); // optional - if different from the default field (left up BlackLab)
        Optional<String> fieldToSearch = getParameter("searchfield", request) ; // optional, if different from default field.
        String displayField = fieldToShow.orElse(corpusMetadata.getMainAnnotatedField());
        Optional<String> queryTargetField = fieldToSearch.filter(field -> !field.equals(displayField)).map(field -> displayField);

        return new BlackLabApi(request, response, config)
            .getDocumentContents(
                    corpusConfig.getCorpusId().orElseThrow(),
                    docId,
                    Optional.of(displayField),
                    fieldToSearch,
                    optTargetField(getParameter("patt", request), queryTargetField),
                    getParameter("pattgapdata", request),
                    page.blacklabPageStart,
                    page.blacklabPageEnd
            )
            .mapError(e -> {
                // when blacklab returns 401, we need to return a 401 to the user (unauthorized - IE you can't do this unless you log in - please log in and try again)
                // when blacklab returns 403, we need to also return 403, (forbidden - IE you're logged in, but you're still not allowed.)
                if (e.getHttpStatusCode() == HttpServletResponse.SC_UNAUTHORIZED) return new HttpException(HttpServletResponse.SC_UNAUTHORIZED, "Please log in to view this document.");
                if (e.getHttpStatusCode() == HttpServletResponse.SC_FORBIDDEN) return new HttpException(HttpServletResponse.SC_FORBIDDEN, "Documents in this corpus cannot be displayed, because the owner has disabled this feature.");
                else return new HttpException(e.getHttpStatusCode(), "An error occurred while retrieving document contents from BlackLab: \n" + e.getMessage());
            });
    }

    /**
     * Optionally request hits from a specific target field (parallel corpora).
     * By default BlackLab will return hits in all versions of the document.
     * This is done by adding <code>rfield(..., targetField)</code> to the query.
     *
     * NOTE KOEN: not sure why we need to this in client code...
     * why can't BlackLab do this itself? Will the wrong hits become highlighted if we don't do this?
     * And what even happens if we don't do this...?
     */
    private Optional<String> optTargetField(Optional<String> query, Optional<String> targetfield) {
        if (query.isPresent() && targetfield.isPresent()) {
            String f = targetfield.get().replace("\\", "\\\\").replace("'", "\\'");
            return Optional.of("rfield(" + query.get() + ", '" + f + "')");
        }
        return query;
    }

    /**
     * Every time we run an xslt transformation, we need to add some standard parameters.
     * These are defined and documented in the builtin search.xml
     * The user can add their own parameters there.
     * Take care to update the search.xml file if you add new parameters here.
     *
     * @param trans
     * @param config
     * @param corpus
     * @param metadata
     */
    private void addStandardXsltParameters(XslTransformer trans, GlobalConfig config, WebsiteConfig corpus, Result<String, HttpException> metadata) {
        String baseUrl = config.get(Keys.CF_URL_ON_CLIENT);
        String corpusId = corpus.getCorpusId().orElseThrow();
        String corpusUrl = baseUrl + "/" + corpus.getCorpusId().orElseThrow();
        if (metadata!=null) {
            final Document doc;
            try {
                 doc = DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(new InputSource(new StringReader(metadata.getResult().orElse("<empty/>"))));
            } catch (SAXException |IOException|ParserConfigurationException e) {
                throw new RuntimeException(e);
            }
            trans.addParameter("metadata", doc);
        }

        // contextRoot is deprecated, but still used in some stylesheets.
        trans.addParameter("contextRoot", baseUrl);
        trans.addParameter("contextPath", baseUrl);
        trans.addParameter("corpusId", corpusId);
        trans.addParameter("corpusPath", corpusUrl);
        corpus.getXsltParameters().forEach(trans::addParameter);
    }

    /**
     * <pre>
     * Return the document snippet, transformed into html.
     * Pagination is automatically retrieved from the request.
     * If everything went well, the transformed document is returned.
     * If an error occurred at any point, a HttpException is returned. The message contains a formatted error message (containing a stacktrace if useful).
     *
     *</pre>
     * @param corpus required for page size
     * @param corpusMetadata required for page size
     * @param config required for authenticating with BlackLab
     * @param docId required for retrieving the document
     * @param docMetadata required for pagination (need to know document length). Will be retrieved if not provided.
     * @return the transformed document contents or an exception if the transformation failed, network failed, etc.
     */
    public Result<String, HttpException> getTransformedDocument(
            WebsiteConfig corpus,
            CorpusConfig corpusMetadata,
            GlobalConfig config,
            String docId,
            Result<String, HttpException> docMetadata
    ) {
        // Metadata required for pagination (need to know document length)
        Result<String, HttpException> metadata = docMetadata.or(() -> getDocumentMetadata(corpus, config, docId));
        return metadata.flatMap(xml -> {
            PaginationInfo pagination = corpus.getPageSize()
                    .map(size -> new PaginationInfo(size, new DocumentInfo(xml, corpusMetadata).getLength(getParameter("field", request)),
                            getIntParameter("wordstart", request), getIntParameter("wordend", request), getIntParameter("findhit", request)))
                    .orElseGet(PaginationInfo::new);
            Result<String, HttpException> contents = getDocumentContent(corpus, corpusMetadata, config, docId, pagination);
            return transformDocument(corpus, corpusMetadata, config, contents, metadata);
        });
    }

    public Result<String, HttpException> getTransformedMetadata(
        CorpusConfig corpus,
        WebsiteConfig corpusConfig,
        GlobalConfig config,
        String docId
    ) {
        Result<String, HttpException> meta = getDocumentMetadata(corpusConfig, config, docId);
        return transformMetadata(corpus, corpusConfig, config, meta);
    }

    /**
     * Transform the contents into html.
     * Errors during transformation are returned as a HttpException containing a formatted error message and stacktrace.
     */
    private Result<String, HttpException> transformDocument(WebsiteConfig corpus, CorpusConfig corpusMetadata, GlobalConfig config, Result<String, HttpException> contents, Result<String, HttpException> metadata) {
        return contents.flatMap(c -> {
            // If the document contents aren't xml, don't bother with the transformer.
            if (!containsSourceXml(c)) {
                return Result.success(renderPlainText(c));
            }

            // we managed to get the contents, and they're definitely xml.
            // Load the transformer.
            return servlet.getStylesheet(corpusMetadata, "article", request, response)
                    .tap(trans -> this.addStandardXsltParameters(trans, config, corpus, metadata))
                    .mapWithErrorHandling(trans -> trans.transform(c))
                    .mapError(e -> HttpException.wrap(e, "Error transforming document: " + e.getMessage()));
        });
    }

    static boolean containsSourceXml(String contents) {
        return XML_TAG_PATTERN.matcher(contents).find();
    }

    static String renderPlainText(String contents) {
        return "<pre>" + HIGHLIGHT_TAG_PATTERN.matcher(contents).replaceAll("<span class=\"hl\"$1>").replace("</hl>", "</span>") + "</pre>";
    }

    /**
     * Transform the contents into html.
     * Errors during transformation are returned as a HttpException containing a formatted error message and stacktrace.
     */
    public Result<String, HttpException> transformMetadata(CorpusConfig corpus, WebsiteConfig corpusConfig, GlobalConfig config, Result<String, HttpException> metadata) {
        return metadata.flatMap(md ->
            servlet.getStylesheet(corpus,"meta",request, response)
            .tap(trans -> trans.addParameter("mainAnnotatedField", corpus.getMainAnnotatedField()))
            .tap(trans -> this.addStandardXsltParameters(trans, config, corpusConfig, null))
            .mapWithErrorHandling(trans -> trans.transform(md))
            .mapError(e -> HttpException.wrap(e, "Error transforming metadata: " + e.getMessage()))
        );
    }

    public static Optional<String> getParameter(String name, HttpServletRequest request) {
        return Optional.ofNullable(request.getParameter(name)).map(StringUtils::trimToNull);
    }

    public static Optional<Integer> getIntParameter(String name, HttpServletRequest request) {
        return getParameter(name, request).map(p -> {
            try {
                return Integer.parseInt(p);
            } catch (NumberFormatException e) {
                logger.fine(String.format("Could not parse parameter '%s', value '%s'. Returning null", name, p));
                return null;
            }
        });
    }

}
