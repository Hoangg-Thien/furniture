package furniture.model.admin.product;

import java.util.List;

// Yêu cầu nhập nhiều sản phẩm từ dữ liệu đã đọc từ file Excel.
public record ImportProductsRequest(
        List<ImportProductRowRequest> rows,
        boolean skipInvalid
) {
}
