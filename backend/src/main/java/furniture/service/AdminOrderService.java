package furniture.service;

import java.util.Map;

import java.time.LocalDate;
import java.util.List;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import furniture.model.admin.PageResponse;
import furniture.model.admin.order.CancelOrderRequest;
import furniture.model.admin.order.ConfirmOrderRequest;
import furniture.model.admin.order.OrderDetailDto;
import furniture.model.admin.order.OrderItemDto;
import furniture.model.admin.order.OrderStatusCountDto;
import furniture.model.admin.order.OrderSummaryDto;
import furniture.repository.AdminOrderRepository;

// Áp dụng các điều kiện chuyển trạng thái cho đơn ở khu vực quản trị.
@Service
public class AdminOrderService {

    private final AdminOrderRepository adminOrderRepository;

    private final AdminInvoiceService adminInvoiceService;

    public AdminOrderService(AdminOrderRepository adminOrderRepository, AdminInvoiceService adminInvoiceService) {
        this.adminInvoiceService = adminInvoiceService;
        this.adminOrderRepository = adminOrderRepository;
    }

    // Chuyển bộ lọc, thời gian và phân trang sang truy vấn danh sách đơn.
    public PageResponse<OrderSummaryDto> getOrders(
            String search,
            String status,
            LocalDate fromDate,
            LocalDate toDate,
            int page,
            int size,
            Map<String, String> adv) {
        return adminOrderRepository.findOrders(search, status, fromDate, toDate, page, size, adv);
    }

    // Báo lỗi nếu mã đơn không tồn tại trong lúc mở chi tiết hoặc đổi trạng thái.
    public OrderDetailDto getOrderDetail(Long id) {
        OrderDetailDto detail = adminOrderRepository.findDetailById(id);
        if (detail == null) {
            throw new IllegalArgumentException("Không tìm thấy đơn hàng với mã ID: " + id);
        }
        return detail;
    }

    // Lấy số đơn theo trạng thái để cập nhật bộ đếm trên trang quản trị.
    public OrderStatusCountDto getStatusCounts() {
        return adminOrderRepository.countByStatus();
    }

    // Khóa đơn PENDING, kiểm tra nhân viên phụ trách rồi chuyển sang CONFIRMED.
    @Transactional
    public void confirmOrder(Long orderId, ConfirmOrderRequest req) {
        adminOrderRepository.lockOrder(orderId);
        OrderDetailDto order = getOrderDetail(orderId);

        if (!"PENDING".equalsIgnoreCase(order.status())) {
            throw new IllegalStateException("Chỉ đơn hàng ở trạng thái PENDING (Chờ xác nhận) mới có thể duyệt đơn!");
        }

        Long targetStaffId = req != null ? req.staffId() : null;
        if (targetStaffId == null || !adminOrderRepository.existsStaffById(targetStaffId)) {
            throw new IllegalArgumentException("Không tìm thấy nhân viên phụ trách hợp lệ trong hệ thống. Vui lòng tạo nhân viên trong Quản lý Nhân Viên.");
        }

        adminOrderRepository.updateStatusAndStaff(orderId, "CONFIRMED", targetStaffId);
    }

    // Khóa đơn, kiểm tra lý do và trạng thái, rồi hoàn tồn và lượt voucher nếu cần.
    @Transactional
    public void cancelOrder(Long orderId, CancelOrderRequest req) {
        adminOrderRepository.lockOrder(orderId);
        OrderDetailDto order = getOrderDetail(orderId);

        if ("COMPLETED".equalsIgnoreCase(order.status()) || "CANCELLED".equalsIgnoreCase(order.status())) {
            throw new IllegalStateException("Đơn hàng ở trạng thái " + order.status() + " là bất biến, không thể hủy!");
        }

        if (req.reason() == null || req.reason().trim().isEmpty()) {
            throw new IllegalArgumentException("Vui lòng cung cấp lý do hủy đơn hàng");
        }

        // 1. Hoàn lại số lượng tồn kho cho các sản phẩm trong đơn
        List<OrderItemDto> items = order.items();
        if (items != null && adminOrderRepository.hasDeductedStock(orderId)) {
            for (OrderItemDto item : items) {
                if (item.productId() != null && item.quantity() != null && item.quantity() > 0) {
                    adminOrderRepository.restoreProductStock(item.productId(), item.quantity());
                }
            }
        }

        // 2. Hoàn lại số lượt voucher nếu đơn có dùng
        Long voucherId = adminOrderRepository.findVoucherIdByOrderId(orderId);
        if (voucherId != null) {
            adminOrderRepository.restoreVoucherUsedQuantity(voucherId);
        }

        // 3. Cập nhật trạng thái CANCELLED kèm lý do
        adminOrderRepository.cancelWithReason(orderId, req.reason().trim());
    }

    // Chỉ chấp nhận bắt đầu vận chuyển khi truy vấn chuyển được đơn CONFIRMED.
    @Transactional
    public void shipOrder(Long orderId) {
        if (adminOrderRepository.shipOrder(orderId) != 1) {
            throw new IllegalStateException("Chỉ đơn hàng đã duyệt (CONFIRMED) mới có thể bắt đầu vận chuyển.");
        }
    }

    // Chuyển đơn SHIPPING sang COMPLETED và ghi hóa đơn COD trong cùng transaction.
    @Transactional
    public void completeOrder(Long orderId) {
        adminOrderRepository.lockOrder(orderId);
        OrderDetailDto order = getOrderDetail(orderId);

        if (!"SHIPPING".equalsIgnoreCase(order.status())) {
            throw new IllegalStateException("Chỉ đơn hàng đang vận chuyển (SHIPPING) mới có thể hoàn tất sau khi giao lắp xong!");
        }

        adminOrderRepository.updateStatus(orderId, "COMPLETED");
        // OrderService.createOrder chỉ nhận COD, nên hóa đơn luôn ghi thu tiền mặt.
        // Ghi hóa đơn ngay trong transaction đang xác nhận giao và thu tiền.
        adminInvoiceService.recordCompletedInvoice(getOrderDetail(orderId), "CASH", order.staffId(),
                "Đã xác nhận giao hàng thành công và thu đủ tiền COD.");
    }
}
