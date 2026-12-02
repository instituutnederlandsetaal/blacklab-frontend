package nl.inl.corpuswebsite.response;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;

import jakarta.servlet.http.HttpServletResponse;
import nl.inl.corpuswebsite.BaseResponse;
import nl.inl.corpuswebsite.utils.ReturnToClientException;

/** Render a custom page or one of the built-in Help and About pages. */
public class IncludePageResponse extends BaseResponse {
    public IncludePageResponse(String route) {
        super(route, false);
    }

    @Override
    protected void completeRequest() throws IOException {
        String pageName = name;
        if ("pages".equals(name)) {
            if (pathParameters.size() != 1) {
                throw new ReturnToClientException(HttpServletResponse.SC_BAD_REQUEST, "Expected a single page name.");
            }
            pageName = pathParameters.get(0);
        }

        File file = servlet.getPageFile(corpus, pageName)
                .orElseThrow(() -> new ReturnToClientException(HttpServletResponse.SC_NOT_FOUND));
        model.put("content", Files.readString(file.toPath()));
        displayHtmlTemplate(servlet.getTemplate("contentpage"));
    }
}
