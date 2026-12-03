package furniture.controller;

import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestAttribute;
import furniture.model.admin.AdminIdentity;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import furniture.model.admin.PageResponse;
import furniture.model.admin.staff.CreateStaffRequest;
import furniture.model.admin.staff.StaffSummaryDto;
import furniture.model.admin.staff.UpdateStaffRequest;
import furniture.service.AdminStaffService;
import jakarta.validation.Valid;

// API hồ sơ nhân viên và trạng thái tài khoản liên kết.
@RestController
@RequestMapping("/api/admin/staff")
@CrossOrigin(origins = "*")
public class AdminStaffController {

    private final AdminStaffService adminStaffService;

    public AdminStaffController(AdminStaffService adminStaffService) {
        this.adminStaffService = adminStaffService;
    }

    // GET /api/admin/staff — Nhận bộ lọc và phân trang của danh sách nhân viên.
    @GetMapping
    public ResponseEntity<?> getStaff(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) Boolean isActive,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size) {
        try {
            String kw = (search != null && !search.trim().isEmpty()) ? search : keyword;
            PageResponse<StaffSummaryDto> result = adminStaffService.searchStaff(kw, isActive, page, size);
            return ResponseEntity.ok(result);
        } catch (Exception ex) {
            ex.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Lỗi tải danh sách nhân viên: " + ex.getMessage()));
        }
    }

    // POST /api/admin/staff — Tạo tài khoản với vai trò nhân viên cùng hồ sơ công việc tương ứng.
    @PostMapping
    public ResponseEntity<?> createStaff(@Valid @RequestBody CreateStaffRequest req) {
        try {
            StaffSummaryDto created = adminStaffService.createStaff(req);
            return ResponseEntity.status(HttpStatus.CREATED).body(created);
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        } catch (Exception ex) {
            ex.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Lỗi khởi tạo nhân viên: " + ex.getMessage()));
        }
    }

    // PUT /api/admin/staff/{id} — Kiểm tra hồ sơ và loại nhân viên trước khi lưu.
    @PutMapping("/{id}")
    public ResponseEntity<?> updateStaff(
            @PathVariable Long id,
            @Valid @RequestBody UpdateStaffRequest req) {
        try {
            adminStaffService.updateStaff(id, req);
            return ResponseEntity.ok(Map.of("message", "Cập nhật hồ sơ nhân viên thành công!"));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        } catch (Exception ex) {
            ex.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Lỗi cập nhật nhân viên: " + ex.getMessage()));
        }
    }

    // PUT /api/admin/staff/{id}/toggle-status — Nhận yêu cầu đổi trạng thái tài khoản liên kết với nhân viên.
    @PutMapping("/{id}/toggle-status")
    public ResponseEntity<?> toggleStaffStatus(
            @PathVariable Long id,
            @RequestAttribute(AdminIdentity.ATTRIBUTE) AdminIdentity identity) {
        try {
            Long currentLoggedInId = identity.userId();
            boolean newStatus = adminStaffService.toggleStaffStatus(id, currentLoggedInId);
            return ResponseEntity.ok(Map.of(
                    "message", newStatus ? "Đã kích hoạt quyền truy cập nhân viên" : "Đã thu hồi quyền truy cập (khóa tài khoản)",
                    "isActive", newStatus));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
        } catch (Exception ex) {
            ex.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Lỗi cập nhật quyền truy cập: " + ex.getMessage()));
        }
    }
}
