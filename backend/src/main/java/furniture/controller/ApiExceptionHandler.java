package furniture.controller;

import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.server.ResponseStatusException;

// Lỗi không được controller tự bắt: trả câu tiếng Việt, không lộ SQL hay tên class ra giao diện.
@RestControllerAdvice
public class ApiExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<Map<String, String>> invalid(IllegalArgumentException ex) {
        return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
    }

    @ExceptionHandler(IllegalStateException.class)
    public ResponseEntity<Map<String, String>> conflict(IllegalStateException ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", ex.getMessage()));
    }

    // Số vượt kiểu int, số lẻ cho trường số nguyên, JSON hỏng.
    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<Map<String, String>> unreadable(HttpMessageNotReadableException ex) {
        return ResponseEntity.badRequest().body(Map.of("error",
                "Dữ liệu gửi lên không hợp lệ: kiểm tra các ô số (phải là số nguyên, không quá lớn) và định dạng ngày."));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<Map<String, String>> notValid(MethodArgumentNotValidException ex) {
        var field = ex.getBindingResult().getFieldError();
        String message = field != null && field.getDefaultMessage() != null
                ? field.getDefaultMessage() : "Dữ liệu nhập chưa hợp lệ.";
        return ResponseEntity.badRequest().body(Map.of("error", message));
    }

    // Postgres: chuỗi quá dài, số tràn cột, trùng khóa.
    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<Map<String, String>> dataIntegrity(DataIntegrityViolationException ex) {
        log.warn("Dữ liệu vi phạm ràng buộc DB", ex);
        return ResponseEntity.badRequest().body(Map.of("error",
                "Dữ liệu quá dài, quá lớn hoặc bị trùng với dữ liệu đã có. Vui lòng kiểm tra lại."));
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, String>> status(ResponseStatusException ex) {
        String reason = ex.getReason() != null ? ex.getReason() : "Yêu cầu không hợp lệ.";
        return ResponseEntity.status(ex.getStatusCode()).body(Map.of("error", reason));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<Map<String, String>> unexpected(Exception ex) throws Exception {
        // 404 tài nguyên tĩnh, sai method, thiếu tham số...: giữ mã lỗi chuẩn của Spring.
        if (ex instanceof ErrorResponse) throw ex;
        log.error("Lỗi hệ thống chưa xử lý", ex);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(Map.of("error", "Có lỗi hệ thống, vui lòng thử lại sau."));
    }
}
