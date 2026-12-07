package furniture.controller;

import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import furniture.model.admin.AdminIdentity;
import furniture.model.contact.ContactRequestDto;
import furniture.model.contact.CreateContactRequest;
import furniture.service.AdminSessionService;
import furniture.service.ContactRequestService;

// API công khai tiếp nhận yêu cầu liên hệ từ trang khách hàng.
@RestController
@RequestMapping("/api/contacts")
@CrossOrigin(origins = "*")
public class ContactController {

    private final ContactRequestService contactRequestService;
    private final AdminSessionService sessions;

    public ContactController(ContactRequestService contactRequestService, AdminSessionService sessions) {
        this.contactRequestService = contactRequestService;
        this.sessions = sessions;
    }

    // POST /api/contacts — Khách hàng (đã đăng nhập hoặc vãng lai) gửi yêu cầu liên hệ tới quản trị viên.
    @PostMapping
    public ResponseEntity<?> submitContact(
            @RequestBody CreateContactRequest req,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        AdminIdentity optionalUser = null;
        if (authorization != null && !authorization.isBlank()) {
            try {
                optionalUser = sessions.authenticate(authorization);
            } catch (Exception ignored) {
                // Khách vẫn có thể gửi yêu cầu liên hệ dù phiên cũ hết hạn.
            }
        }
        try {
            ContactRequestDto created = contactRequestService.submitContact(req, optionalUser);
            return ResponseEntity.status(HttpStatus.CREATED).body(created);
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        } catch (Exception ex) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Không thể gửi yêu cầu liên hệ. Vui lòng thử lại sau."));
        }
    }

    // GET /api/contacts/my — Trả danh sách yêu cầu liên hệ của khách hàng đang đăng nhập cho chuông thông báo.
    @GetMapping("/my")
    public ResponseEntity<?> myContacts(
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        if (authorization == null || authorization.isBlank()) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", "Vui lòng đăng nhập để xem thông báo liên hệ."));
        }
        AdminIdentity user;
        try {
            user = sessions.authenticate(authorization);
        } catch (Exception ex) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", "Phiên đăng nhập không hợp lệ hoặc đã hết hạn."));
        }
        if (!"CUSTOMER".equals(user.role()) || user.customerId() == null) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("error", "Chỉ tài khoản khách hàng mới xem được mục này."));
        }
        return ResponseEntity.ok(contactRequestService.getCustomerContacts(user.customerId()));
    }
}
