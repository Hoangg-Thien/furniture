package furniture.controller;

import furniture.model.admin.statistics.CategoryRevenueDto;
import furniture.model.admin.statistics.DailyRevenuePointDto;
import furniture.model.admin.statistics.DashboardOverviewDto;
import furniture.model.admin.statistics.DeadStockProductDto;
import furniture.model.admin.statistics.ProductPeriodSalesDto;
import furniture.model.admin.statistics.TopProductDto;
import furniture.model.admin.statistics.VoucherReportDto;
import furniture.service.AdminStatisticsService;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

// API các chỉ số, biểu đồ và tệp Excel bán hàng.
@RestController
@RequestMapping("/api/admin/statistics")
@CrossOrigin(origins = "*")
public class AdminStatisticsController {

    private final AdminStatisticsService statisticsService;

    public AdminStatisticsController(AdminStatisticsService statisticsService) {
        this.statisticsService = statisticsService;
    }

    // Đổi lỗi khoảng thời gian sang phản hồi lỗi API.
    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<Map<String, String>> handleInvalidRange(IllegalArgumentException exception) {
        return ResponseEntity.badRequest().body(Map.of("message", exception.getMessage()));
    }

    // GET /api/admin/statistics/overview — ánh xạ request tới nghiệp vụ getOverview.
    @GetMapping("/overview")
    public ResponseEntity<DashboardOverviewDto> getOverview(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate fromDate,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate toDate
    ) {
        return ResponseEntity.ok(statisticsService.getOverview(fromDate, toDate));
    }

    // GET /api/admin/statistics/revenue-trend — Nhận kỳ báo cáo và trả các điểm xu hướng theo ngày.
    @GetMapping("/revenue-trend")
    public ResponseEntity<List<DailyRevenuePointDto>> getRevenueTrend(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate fromDate,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate toDate
    ) {
        return ResponseEntity.ok(statisticsService.getDailyRevenueTrend(fromDate, toDate));
    }

    // GET /api/admin/statistics/category-share — Nhận kỳ báo cáo và trả dữ liệu tỷ trọng danh mục.
    @GetMapping("/category-share")
    public ResponseEntity<List<CategoryRevenueDto>> getCategoryShare(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate fromDate,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate toDate
    ) {
        return ResponseEntity.ok(statisticsService.getCategoryRevenueShare(fromDate, toDate));
    }

    // GET /api/admin/statistics/top-products — Trả danh sách bán chạy với số kết quả được yêu cầu.
    @GetMapping("/top-products")
    public ResponseEntity<List<TopProductDto>> getTopProducts(
            @RequestParam(defaultValue = "5") int limit
    ) {
        return ResponseEntity.ok(statisticsService.getTopSellingProducts(limit));
    }

    // GET /api/admin/statistics/dead-stock — Trả dữ liệu hàng tồn để hiển thị trong báo cáo quản trị.
    @GetMapping("/dead-stock")
    public ResponseEntity<List<DeadStockProductDto>> getDeadStock(
            @RequestParam(defaultValue = "5") int limit
    ) {
        return ResponseEntity.ok(statisticsService.getDeadStockProducts(limit));
    }

    // GET /api/admin/statistics/product-sales?period=quarter&year=2026 — Top 5 sản phẩm theo tháng, quý hoặc năm.
    @GetMapping("/product-sales")
    public ResponseEntity<List<ProductPeriodSalesDto>> getProductSales(
            @RequestParam(defaultValue = "quarter") String period,
            @RequestParam int year
    ) {
        return ResponseEntity.ok(statisticsService.getProductSalesByPeriod(period, year));
    }

    // GET /api/admin/statistics/voucher-efficiency — ánh xạ request tới nghiệp vụ getVoucherEfficiency.
    @GetMapping("/voucher-efficiency")
    public ResponseEntity<List<VoucherReportDto>> getVoucherEfficiency() {
        return ResponseEntity.ok(statisticsService.getVoucherEfficiency());
    }

    // GET /api/admin/statistics/export-excel — ánh xạ request tới nghiệp vụ exportSalesExcel.
    @GetMapping("/export-excel")
    public ResponseEntity<byte[]> exportSalesExcel(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate fromDate,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate toDate
    ) {
        byte[] excelBytes = statisticsService.exportSalesExcel(fromDate, toDate);
        String filename = "bao_cao_doanh_thu_" + LocalDate.now() + ".xls";

        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + filename + "\"")
                .header(HttpHeaders.CONTENT_TYPE, "application/vnd.ms-excel; charset=UTF-8")
                .body(excelBytes);
    }
}
