package furniture.model.admin.product;

import java.util.List;

// Kết quả tổng hợp sau khi kiểm tra và nhập danh sách sản phẩm từ Excel.
public record ImportProductsResponse(
        int totalRows,
        int importedCount,
        int skippedCount,
        List<ImportRowError> errors,
        List<ProductDetailDto> importedProducts
) {
    // Mô tả lỗi chi tiết gắn theo số dòng trong file Excel.
    public record ImportRowError(int rowNumber, String productName, String message) {
    }
}
