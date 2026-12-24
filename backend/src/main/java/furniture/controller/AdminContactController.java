package furniture.controller;

import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import furniture.model.admin.AdminIdentity;
import furniture.model.contact.ContactRequestDto;
import furniture.model.contact.UpdateContactRequest;
import furniture.service.ContactRequestService;

// API quản lý yêu cầu liên hệ dành riêng cho Quản trị viên (ADMIN).
@RestController
@RequestMapping("/api/admin/contacts")
@CrossOrigin(origins = "*")
public class AdminContactController {

    private final ContactRequestService contactRequestService;

    public AdminContactController(ContactRequestService contactRequestService) {
        this.contactRequestService = contactRequestService;
    }

    // GET /api/admin/contacts — Lấy danh sách yêu cầu liên hệ theo trạng thái và từ khóa.
    @GetMapping
    public ResponseEntity<?> listContacts(
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String search,
            @RequestParam(defaultValue = "100") int limit,
            @RequestParam Map<String, String> query) {
        try {
            int safeLimit = Math.max(1, Math.min(limit, 500));
            List<ContactRequestDto> items = contactRequestService.getContacts(status, search, safeLimit, query);
            return ResponseEntity.ok(items);
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        }
    }

    // GET /api/admin/contacts/counts — Đếm số lượng yêu cầu theo từng trạng thái.
    @GetMapping("/counts")
    public ResponseEntity<Map<String, Long>> counts() {
        return ResponseEntity.ok(contactRequestService.getCounts());
    }

    // GET /api/admin/contacts/{id} — Xem chi tiết một yêu cầu liên hệ.
    @GetMapping("/{id}")
    public ResponseEntity<?> detail(@PathVariable Long id) {
        try {
            return ResponseEntity.ok(contactRequestService.getById(id));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", ex.getMessage()));
        }
    }

    // PUT /api/admin/contacts/{id} — Quản trị viên cập nhật trạng thái và ghi chú xử lý.
    @PutMapping("/{id}")
    public ResponseEntity<?> update(
            @PathVariable Long id,
            @RequestBody UpdateContactRequest req,
            @RequestAttribute(AdminIdentity.ATTRIBUTE) AdminIdentity identity) {
        try {
            return ResponseEntity.ok(contactRequestService.updateContact(id, req, identity.userId()));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        }
    }
}
