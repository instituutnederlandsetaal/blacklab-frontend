package nl.inl.corpuswebsite.utils;

import static org.junit.Assert.assertEquals;

import java.net.InetSocketAddress;
import java.util.Set;
import java.util.concurrent.atomic.AtomicReference;

import org.junit.Test;

import com.sun.net.httpserver.HttpServer;

public class TestAuthRequest {
    @Test
    public void forwardsCookiesWithoutAdditionalHeaders() throws Exception {
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        var received = new AtomicReference<String>("");
        server.createContext("/", exchange -> {
            try (exchange) {
                String cookies = exchange.getRequestHeaders().getFirst("Cookie");
                if (cookies != null) received.set(cookies);
                exchange.sendResponseHeaders(204, -1);
            }
        });
        server.start();
        try {
            new AuthRequest("http://127.0.0.1:" + server.getAddress().getPort())
                    .cookie("one", "1").cookie("two", "2").request(false).getOrThrow();
            assertEquals(Set.of("one=1", "two=2"), Set.of(received.get().split("; ")));
        } finally {
            server.stop(0);
        }
    }
}
