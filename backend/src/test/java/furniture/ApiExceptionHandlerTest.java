package furniture;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;

import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.web.servlet.resource.NoResourceFoundException;
import org.springframework.http.HttpMethod;

import furniture.controller.ApiExceptionHandler;

class ApiExceptionHandlerTest {

    private final ApiExceptionHandler handler = new ApiExceptionHandler();

    @Test
    void databaseErrorsDoNotLeakSql() {
        var response = handler.dataIntegrity(new DataIntegrityViolationException(
                "PreparedStatementCallback; SQL [UPDATE public.products SET ...]; ERROR: value too long for type character varying(200)"));
        assertEquals(400, response.getStatusCode().value());
        assertFalse(response.getBody().get("error").contains("SQL"));
    }

    @Test
    void unexpectedErrorsBecomeGenericMessage() throws Exception {
        var response = handler.unexpected(new NullPointerException("furniture.service.Secret.field is null"));
        assertEquals(500, response.getStatusCode().value());
        assertEquals("Có lỗi hệ thống, vui lòng thử lại sau.", response.getBody().get("error"));
    }

    @Test
    void springStandardErrorsKeepTheirOwnStatus() {
        var notFound = new NoResourceFoundException(HttpMethod.GET, "/favicon.ico", "favicon.ico");
        assertSame(notFound, assertThrows(NoResourceFoundException.class, () -> handler.unexpected(notFound)));
    }
}
