package nl.inl.corpuswebsite;

import static org.junit.Assert.*;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Optional;

import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import nl.inl.corpuswebsite.response.ApiResponse;
import nl.inl.corpuswebsite.response.StaticFileResponse;
import nl.inl.corpuswebsite.utils.CorpusFileUtil;
import nl.inl.corpuswebsite.utils.HttpException;
import nl.inl.corpuswebsite.utils.Result;
import nl.inl.corpuswebsite.utils.ReturnToClientException;

public class TestIncludePages {
    @Rule public TemporaryFolder configs = new TemporaryFolder();
    private final Optional<String> corpus = Optional.of("books");
    private final MainServlet servlet = new MainServlet() {
        @Override
        public Optional<File> getProjectFile(Optional<String> corpus, String... paths) {
            return CorpusFileUtil.getProjectFile(configs.getRoot().getPath(), corpus, Optional.of("default"), paths);
        }
    };

    private File create(String filename) throws IOException {
        Path path = configs.getRoot().toPath().resolve(filename);
        Files.createDirectories(path.getParent());
        return Files.createFile(path).toFile();
    }

    @Test
    public void helpAndAboutPreferCorpusOverridesAndThenTheNewLayout() throws IOException {
        for (String name : List.of("help", "about")) {
            String filename = name + ".inc";
            assertTrue(servlet.getPageFile(corpus, name).orElseThrow().toPath()
                    .endsWith(Path.of("interface-default", "pages", filename)));
            for (String directory : List.of("default/", "default/pages/", "books/", "books/pages/")) {
                File preferred = create(directory + filename);
                assertEquals(preferred, servlet.getPageFile(corpus, name).orElseThrow());
            }
            File siteDefault = configs.getRoot().toPath().resolve("default/pages/" + filename).toFile();
            assertEquals(siteDefault, servlet.getPageFile(Optional.empty(), name).orElseThrow());
        }
    }

    @Test
    public void customPagesOnlyUseThePrivatePagesDirectory() throws IOException {
        create("books/credits.inc");
        create("books/static/pages/credits.inc");
        assertTrue(servlet.getPageFile(corpus, "credits").isEmpty());
        assertEquals(create("default/pages/credits.inc"), servlet.getPageFile(corpus, "credits").orElseThrow());
        assertEquals(create("books/pages/credits.inc"), servlet.getPageFile(corpus, "credits").orElseThrow());
    }

    @Test
    public void pageApiRendersTheNamedTemplateWithItsContext() throws IOException {
        Files.writeString(create("books/pages/credits.inc").toPath(), "<p>$displayName</p>");
        BaseResponse api = new ApiResponse() {
            @Override
            protected void sendResult(Result<String, HttpException> result, String contentType) {
                assertEquals("<p>Books</p>", result.getOrThrow());
                assertEquals("text/html; charset=utf-8", contentType);
            }
        };
        api.servlet = servlet;
        api.corpus = corpus;
        api.model.put("displayName", "Books");
        api.pathParameters = List.of("pages", "credits");
        api.completeRequest();
    }

    @Test
    public void staticHandlerRejectsLegacyTemplateSources() throws IOException {
        create("books/static/pages/credits.INC");
        BaseResponse response = new StaticFileResponse();
        response.servlet = servlet;
        response.corpus = corpus;
        response.pathParameters = List.of("pages", "credits.INC");
        assertEquals(404, assertThrows(ReturnToClientException.class, response::completeRequest).getHttpStatusCode());
    }
}
