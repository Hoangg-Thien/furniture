package furniture.controller;

import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestAttribute;
import furniture.model.admin.AdminIdentity;
import org.springframework.web.bind.annotation.RestController;

import furniture.model.admin.supplier.CreateReceiptRequest;
import furniture.model.admin.supplier.PurchaseReceiptSummaryDto;
import furniture.model.admin.supplier.SupplierRequest;
import furniture.model.admin.supplier.SupplierResponse;
import furniture.service.AdminSupplierService;
import jakarta.validation.Valid;

// API nhà cung cấp và dữ liệu phiếu nhập.
@RestController
@RequestMapping("/api/admin/suppliers")
@CrossOrigin(origins = "*")
public class AdminSupplierController {

    private final AdminSupplierService adminSupplierService;

    public AdminSupplierController(AdminSupplierService adminSupplierService) {
        this.adminSupplierService = adminSupplierService;
    }

    // GET /api/admin/suppliers — Lấy danh sách nhà cung cấp theo từ khóa.
    @GetMapping
    public ResponseEntity<List<SupplierResponse>> getAllSuppliers(
            @RequestParam(required = false) String search) {
        List<SupplierResponse> list = adminSupplierService.getAllSuppliers(search);
        return ResponseEntity.ok(list);
    }

    // GET /api/admin/suppliers/{id} — Đọc thông tin một nhà cung cấp trước khi mở hoặc sửa.
    @GetMapping("/{id}")
    public ResponseEntity<?> getSupplierById(@PathVariable Long id) {
        try {
            SupplierResponse response = adminSupplierService.getSupplierById(id);
            return ResponseEntity.ok(response);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", e.getMessage()));
        }
    }

    // POST /api/admin/suppliers — Kiểm tra tên và liên hệ trước khi ghi hồ sơ mới.
    @PostMapping
    public ResponseEntity<?> createSupplier(@Valid @RequestBody SupplierRequest req) {
        try {
            SupplierResponse created = adminSupplierService.createSupplier(req);
            return ResponseEntity.status(HttpStatus.CREATED).body(created);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // PUT /api/admin/suppliers/{id} — Kiểm tra dữ liệu và tên trùng ngoài hồ sơ đang sửa.
    @PutMapping("/{id}")
    public ResponseEntity<?> updateSupplier(@PathVariable Long id, @Valid @RequestBody SupplierRequest req) {
        try {
            SupplierResponse updated = adminSupplierService.updateSupplier(id, req);
            return ResponseEntity.ok(updated);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // DELETE /api/admin/suppliers/{id} — Kiểm tra lịch sử phiếu nhập trước khi xóa nhà cung cấp.
    @DeleteMapping("/{id}")
    public ResponseEntity<?> deleteSupplier(@PathVariable Long id) {
        try {
            adminSupplierService.deleteSupplier(id);
            return ResponseEntity.ok(Map.of("message", "Đã xóa nhà cung cấp thành công"));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", e.getMessage()));
        } catch (IllegalStateException e) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", e.getMessage()));
        }
    }

    // GET /api/admin/suppliers/{id}/receipts — Trả lịch sử phiếu của nhà cung cấp theo ID.
    @GetMapping("/{id}/receipts")
    public ResponseEntity<?> getReceipts(@PathVariable Long id) {
        try {
            List<PurchaseReceiptSummaryDto> list = adminSupplierService.getReceiptHistory(id);
            return ResponseEntity.ok(list);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", e.getMessage()));
        }
    }

    // GET /api/admin/suppliers/{id}/receipts/{receiptId}/items — Lấy các dòng nhập của phiếu thuộc nhà cung cấp đang xem.
    @GetMapping("/{id}/receipts/{receiptId}/items")
    public ResponseEntity<?> getReceiptItems(
            @PathVariable Long id,
            @PathVariable Long receiptId) {
        try {
            return ResponseEntity.ok(adminSupplierService.getReceiptItems(id, receiptId));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", e.getMessage()));
        }
    }

    // POST /api/admin/suppliers/{id}/receipts — Nhận phiếu mới ở PENDING và gắn nhân viên phụ trách.
    @PostMapping("/{id}/receipts")
    public ResponseEntity<?> createReceipt(
            @PathVariable Long id,
            @RequestBody CreateReceiptRequest req,
            @RequestAttribute(AdminIdentity.ATTRIBUTE) AdminIdentity identity) {
        try {
            if ("STAFF".equals(identity.role())) req = new CreateReceiptRequest(identity.staffId(), req.status(), req.items());
            if (!"PENDING".equalsIgnoreCase(req.status())) throw new IllegalArgumentException("Phiếu mới phải chờ kiểm đếm và gửi admin duyệt.");
            Long receiptId = adminSupplierService.createReceipt(id, req, identity.userId());
            return ResponseEntity.status(HttpStatus.CREATED).body(Map.of(
                    "message", "Tạo phiếu nhập kho thành công",
                    "receiptId", receiptId
            ));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of("error", e.getMessage()));
        }
    }

    // PATCH /api/admin/suppliers/{id}/receipts/{receiptId}/status — Nhận yêu cầu hủy phiếu qua endpoint trạng thái.
    @PatchMapping("/{id}/receipts/{receiptId}/status")
    public ResponseEntity<?> updateReceiptStatus(
            @PathVariable Long id,
            @PathVariable Long receiptId,
            @RequestBody Map<String, String> body) {
        try {
            String status = body.get("status");
            if (!"CANCELLED".equalsIgnoreCase(status)) throw new IllegalArgumentException("Vui lòng dùng quy trình gửi kiểm đếm và admin duyệt để hoàn tất phiếu.");
            adminSupplierService.updateReceiptStatus(id, receiptId, status);
            return ResponseEntity.ok(Map.of("message", "Đã cập nhật trạng thái phiếu nhập"));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }
}
