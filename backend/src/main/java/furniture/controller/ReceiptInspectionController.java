package furniture.controller;

import java.util.*;
import org.springframework.web.bind.annotation.*;
import furniture.model.admin.AdminIdentity;
import furniture.service.ReceiptInspectionService;

// API hàng chờ, số thực đếm và kết quả duyệt phiếu nhập.
@RestController
@RequestMapping("/api/admin/suppliers")
@CrossOrigin(origins = "*")
public class ReceiptInspectionController {
    private final ReceiptInspectionService service;
    public ReceiptInspectionController(ReceiptInspectionService service) { this.service = service; }
    public record Counts(Map<Long, Integer> counts) {}
    public record Review(Boolean approve, String reason) {}
    // GET /api/admin/suppliers/receipt-approvals — Trả các phiếu đã gửi kiểm đếm đang chờ quản trị duyệt.
    @GetMapping("/receipt-approvals")
    public Object queue(@RequestAttribute(AdminIdentity.ATTRIBUTE) AdminIdentity actor) { return service.queue(actor); }
    // GET /api/admin/suppliers/{supplierId}/receipts/{id}/inspection — Trả số kiểm đếm và tiến độ duyệt cho một phiếu.
    @GetMapping("/{supplierId}/receipts/{id}/inspection")
    public Object detail(@PathVariable Long supplierId, @PathVariable Long id) { return service.detail(supplierId, id); }
    // POST /api/admin/suppliers/{supplierId}/receipts/{id}/inspection — Nhận số lượng thực đếm theo từng sản phẩm.
    @PostMapping("/{supplierId}/receipts/{id}/inspection")
    public Object submit(@PathVariable Long supplierId, @PathVariable Long id, @RequestBody Counts body, @RequestAttribute(AdminIdentity.ATTRIBUTE) AdminIdentity actor) {
        service.submit(supplierId, id, body.counts(), actor); return Map.of("message", "Đã gửi admin duyệt. Tồn kho chưa thay đổi.");
    }
    // POST /api/admin/suppliers/{supplierId}/receipts/{id}/review — Nhận quyết định duyệt hoặc trả lại phiếu cùng lý do.
    @PostMapping("/{supplierId}/receipts/{id}/review")
    public Object review(@PathVariable Long supplierId, @PathVariable Long id, @RequestBody Review body, @RequestAttribute(AdminIdentity.ATTRIBUTE) AdminIdentity actor) {
        if (body.approve() == null) throw new IllegalArgumentException("Vui lòng chọn quyết định duyệt.");
        service.review(supplierId, id, body.approve(), body.reason(), actor); return Map.of("message", "Đã xử lý phiếu nhập.");
    }
    // Đổi lỗi kiểm đếm hoặc duyệt thành phản hồi lỗi API.
    @ExceptionHandler(IllegalArgumentException.class)
    @ResponseStatus(org.springframework.http.HttpStatus.BAD_REQUEST)
    public Object invalid(IllegalArgumentException error) { return Map.of("error", error.getMessage()); }
}
