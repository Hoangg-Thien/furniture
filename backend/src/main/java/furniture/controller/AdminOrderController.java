package furniture.controller;

import java.time.LocalDate;
import java.util.Map;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestAttribute;
import furniture.model.admin.AdminIdentity;
import org.springframework.web.bind.annotation.RestController;

import furniture.model.admin.PageResponse;
import furniture.model.admin.order.CancelOrderRequest;
import furniture.model.admin.order.ConfirmOrderRequest;
import furniture.model.admin.order.OrderDetailDto;
import furniture.model.admin.order.OrderStatusCountDto;
import furniture.model.admin.order.OrderSummaryDto;
import furniture.service.AdminOrderService;
import jakarta.validation.Valid;

// API danh sách và chuyển trạng thái đơn trong quản trị.
@RestController
@RequestMapping("/api/admin/orders")
@CrossOrigin(origins = "*")
public class AdminOrderController {

    private final AdminOrderService adminOrderService;

    public AdminOrderController(AdminOrderService adminOrderService) {
        this.adminOrderService = adminOrderService;
    }

    // GET /api/admin/orders — Nhận điều kiện lọc từ giao diện và trả kết quả truy vấn.
    @GetMapping
    public ResponseEntity<PageResponse<OrderSummaryDto>> getOrders(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate fromDate,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate toDate,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size) {

        PageResponse<OrderSummaryDto> result = adminOrderService.getOrders(search, status, fromDate, toDate, page, size);
        return ResponseEntity.ok(result);
    }

    // GET /api/admin/orders/counts — Trả số liệu tổng hợp để giao diện dựng bộ lọc theo trạng thái.
    @GetMapping("/counts")
    public ResponseEntity<OrderStatusCountDto> getStatusCounts() {
        return ResponseEntity.ok(adminOrderService.getStatusCounts());
    }

    // GET /api/admin/orders/{id} — Báo lỗi nếu mã đơn không tồn tại trong lúc mở chi tiết hoặc đổi trạng thái.
    @GetMapping("/{id}")
    public ResponseEntity<?> getOrderDetail(@PathVariable Long id) {
        try {
            OrderDetailDto detail = adminOrderService.getOrderDetail(id);
            return ResponseEntity.ok(detail);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Lỗi tải chi tiết đơn hàng: " + e.getMessage()));
        }
    }

    // PUT /api/admin/orders/{id}/confirm — Khóa đơn PENDING, kiểm tra nhân viên phụ trách rồi chuyển sang CONFIRMED.
    @PutMapping("/{id}/confirm")
    public ResponseEntity<?> confirmOrder(
            @PathVariable Long id,
            @Valid @RequestBody ConfirmOrderRequest req,
            @RequestAttribute(AdminIdentity.ATTRIBUTE) AdminIdentity identity) {
        try {
            if ("STAFF".equals(identity.role()) && identity.staffId() == null) {
                throw new IllegalArgumentException("Tài khoản chưa được liên kết với hồ sơ nhân viên.");
            }
            if ("STAFF".equals(identity.role())) req = new ConfirmOrderRequest(identity.staffId(), req.notes());
            adminOrderService.confirmOrder(id, req);
            return ResponseEntity.ok(Map.of("message", "Đã xác nhận đơn hàng và gán nhân viên phụ trách thành công!"));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        } catch (IllegalStateException e) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Lỗi duyệt đơn hàng: " + e.getMessage()));
        }
    }

    // PUT /api/admin/orders/{id}/cancel — Khóa đơn, kiểm tra lý do và trạng thái, rồi hoàn tồn và lượt voucher nếu cần.
    @PutMapping("/{id}/cancel")
    public ResponseEntity<?> cancelOrder(
            @PathVariable Long id,
            @Valid @RequestBody CancelOrderRequest req) {
        try {
            adminOrderService.cancelOrder(id, req);
            return ResponseEntity.ok(Map.of("message", "Đã hủy đơn hàng, hoàn trả tồn kho và hoàn voucher thành công!"));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        } catch (IllegalStateException e) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Lỗi khi hủy đơn hàng: " + e.getMessage()));
        }
    }

    // PUT /api/admin/orders/{id}/complete — Nhận điều kiện lọc từ giao diện và trả kết quả truy vấn.
    @PutMapping("/{id}/complete")
    public ResponseEntity<?> completeOrder(@PathVariable Long id) {
        try {
            adminOrderService.completeOrder(id);
            return ResponseEntity.ok(Map.of("message", "Đã hoàn tất giao hàng, xác nhận thu tiền COD và ghi nhận hóa đơn!"));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        } catch (IllegalStateException e) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Lỗi hoàn tất đơn hàng: " + e.getMessage()));
        }
    }

    // PUT /api/admin/orders/{id}/ship — Chỉ chấp nhận bắt đầu vận chuyển khi truy vấn chuyển được đơn CONFIRMED.
    @PutMapping("/{id}/ship")
    public ResponseEntity<?> shipOrder(@PathVariable Long id) {
        try {
            adminOrderService.shipOrder(id);
            return ResponseEntity.ok(Map.of("message", "Đơn hàng đã bắt đầu vận chuyển!"));
        } catch (IllegalStateException e) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Không thể cập nhật vận chuyển. Vui lòng thử lại."));
        }
    }
}
