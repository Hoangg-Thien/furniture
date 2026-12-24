package furniture.service;

import java.math.BigDecimal;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import furniture.model.admin.PageResponse;
import furniture.model.admin.category.CategoryResponse;
import furniture.model.admin.product.ImportProductRowRequest;
import furniture.model.admin.product.ImportProductsRequest;
import furniture.model.admin.product.ImportProductsResponse;
import furniture.model.admin.product.ImportProductsResponse.ImportRowError;
import furniture.model.admin.product.ProductDetailDto;
import furniture.model.admin.product.ProductImageDto;
import furniture.model.admin.product.ProductSummaryDto;
import furniture.model.admin.product.SaveProductRequest;
import furniture.repository.AdminCategoryRepository;
import furniture.repository.AdminProductRepository;
import furniture.repository.ProductAuditRepository;
import furniture.model.admin.product.ProductAuditDto;

// Áp dụng quy tắc khi thay đổi sản phẩm, ảnh và lịch sử chỉnh sửa.
@Service
public class AdminProductService {

    // Giới hạn nghiệp vụ, thấp hơn nhiều so với NUMERIC(15,2) để tổng đơn/hóa đơn cũng không tràn.
    static final BigDecimal MAX_PRICE = new BigDecimal("10000000000");
    static final int MAX_QUANTITY = 1_000_000;

    private final AdminProductRepository adminProductRepository;
    private final AdminCategoryRepository adminCategoryRepository;
    private final FileStorageService fileStorageService;
    private final ProductAuditRepository audit;

    public AdminProductService(
            AdminProductRepository adminProductRepository,
            AdminCategoryRepository adminCategoryRepository,
            FileStorageService fileStorageService,
            ProductAuditRepository audit) {
        this.adminProductRepository = adminProductRepository;
        this.adminCategoryRepository = adminCategoryRepository;
        this.fileStorageService = fileStorageService;
        this.audit = audit;
    }

    // Chuyển bộ lọc sản phẩm sang truy vấn phân trang.
    public PageResponse<ProductSummaryDto> searchProducts(
            Long categoryId, String search, Boolean lowStock, Boolean isActive,
            BigDecimal minPrice, BigDecimal maxPrice, int page, int size, Map<String, String> adv) {
        if (minPrice != null && maxPrice != null && minPrice.compareTo(maxPrice) > 0) {
            throw new IllegalArgumentException("Giá từ không được lớn hơn giá đến");
        }
        return adminProductRepository.searchProducts(categoryId, search, lowStock, isActive, minPrice, maxPrice, page, size, adv);
    }

    // Đọc dữ liệu chi tiết để hiển thị hoặc làm đầu vào cho thao tác quản trị.
    public ProductDetailDto getProductDetail(Long id) {
        ProductDetailDto detail = adminProductRepository.findDetailById(id);
        if (detail == null) {
            throw new IllegalArgumentException("Không tìm thấy sản phẩm với ID: " + id);
        }
        return detail;
    }

    // Xác thực dữ liệu rồi tạo sản phẩm và ghi nhận thay đổi.
    @Transactional
    public ProductDetailDto createProduct(SaveProductRequest req, Long actorUserId) {
        validateProductRequest(req);

        if (!adminCategoryRepository.existsById(req.categoryId())) {
            throw new IllegalArgumentException("Loại nội thất (Category ID: " + req.categoryId() + ") không tồn tại trong hệ thống");
        }

        Long productId = persistNewProduct(req, actorUserId);
        return getProductDetail(productId);
    }

    private Long persistNewProduct(SaveProductRequest req, Long actorUserId) {
        Long productId = adminProductRepository.insertProduct(req);

        // Nếu có truyền imageUrl ngay khi tạo, lưu luôn vào product_images làm ảnh chính
        if (req.imageUrl() != null && !req.imageUrl().trim().isEmpty()) {
            adminProductRepository.insertProductImage(productId, req.imageUrl().trim(), true, 1);
        }

        audit.record(productId, actorUserId, Map.of());
        return productId;
    }

    // Kiểm tra và nhập hàng loạt sản phẩm từ dữ liệu đọc từ file Excel.
    @Transactional
    public ImportProductsResponse importProducts(ImportProductsRequest req, Long actorUserId) {
        if (req == null || req.rows() == null || req.rows().isEmpty()) {
            throw new IllegalArgumentException("Danh sách sản phẩm nhập từ Excel đang trống");
        }
        if (req.rows().size() > 500) {
            throw new IllegalArgumentException("Chỉ hỗ trợ nhập tối đa 500 sản phẩm mỗi lần");
        }

        List<CategoryResponse> categories = adminCategoryRepository.findAllWithProductCount(null, null);
        Map<Long, CategoryResponse> categoryById = new HashMap<>();
        Map<String, CategoryResponse> categoryByName = new HashMap<>();
        for (CategoryResponse category : categories) {
            if (category.id() != null) {
                categoryById.put(category.id(), category);
            }
            if (category.name() != null && !category.name().trim().isEmpty()) {
                categoryByName.putIfAbsent(normalizeLookupKey(category.name()), category);
            }
        }

        List<ImportRowError> errors = new ArrayList<>();
        List<ValidatedImportItem> validItems = new ArrayList<>();
        Set<String> seenSkus = new HashSet<>();

        for (int index = 0; index < req.rows().size(); index++) {
            ImportProductRowRequest row = req.rows().get(index);
            int rowNumber = (row != null && row.rowNumber() != null && row.rowNumber() > 0)
                    ? row.rowNumber()
                    : index + 2;
            String productName = (row != null && row.name() != null) ? row.name().trim() : "";

            try {
                SaveProductRequest validatedReq = validateAndBuildImportRequest(
                        row, categoryById, categoryByName, seenSkus
                );
                validItems.add(new ValidatedImportItem(validatedReq, row));
            } catch (IllegalArgumentException ex) {
                errors.add(new ImportRowError(rowNumber, productName, ex.getMessage()));
            }
        }

        int totalRows = req.rows().size();
        if ((!errors.isEmpty() && !req.skipInvalid()) || validItems.isEmpty()) {
            return new ImportProductsResponse(totalRows, 0, errors.size(), errors, List.of());
        }

        List<ProductDetailDto> importedProducts = new ArrayList<>();
        for (ValidatedImportItem item : validItems) {
            Long productId = persistNewProduct(item.productRequest(), actorUserId);
            adminProductRepository.insertProductDetails(productId, item.rawRow());
            importedProducts.add(getProductDetail(productId));
        }

        return new ImportProductsResponse(
                totalRows,
                importedProducts.size(),
                errors.size(),
                errors,
                importedProducts
        );
    }

    private SaveProductRequest validateAndBuildImportRequest(
            ImportProductRowRequest row,
            Map<Long, CategoryResponse> categoryById,
            Map<String, CategoryResponse> categoryByName,
            Set<String> seenSkus) {
        if (row == null) {
            throw new IllegalArgumentException("Dòng dữ liệu trống hoặc không hợp lệ");
        }
        String name = row.name() != null ? row.name().trim() : "";
        if (name.isEmpty()) {
            throw new IllegalArgumentException("Tên sản phẩm không được để trống");
        }
        if (name.length() > 200) {
            throw new IllegalArgumentException("Tên sản phẩm không được vượt quá 200 ký tự");
        }

        Long resolvedCategoryId = resolveCategoryId(row, categoryById, categoryByName);
        String unit = (row.unit() != null && !row.unit().trim().isEmpty()) ? row.unit().trim() : "Cái";
        if (unit.length() > 50) {
            throw new IllegalArgumentException("Đơn vị tính không được vượt quá 50 ký tự");
        }

        SaveProductRequest saveReq = new SaveProductRequest(
                name,
                resolvedCategoryId,
                unit,
                row.sellingPrice(),
                row.quantity(),
                row.description(),
                row.imageUrl(),
                row.isActive()
        );
        validateProductRequest(saveReq);

        if (row.weightKg() != null && row.weightKg().compareTo(BigDecimal.ZERO) < 0) {
            throw new IllegalArgumentException("Khối lượng không được âm");
        }
        if (row.warrantyMonths() != null && row.warrantyMonths() < 0) {
            throw new IllegalArgumentException("Thời gian bảo hành không được âm");
        }
        if (row.sku() != null && !row.sku().trim().isEmpty()) {
            String sku = row.sku().trim();
            if (sku.length() > 50) {
                throw new IllegalArgumentException("Mã SKU không được vượt quá 50 ký tự");
            }
            String skuKey = sku.toLowerCase(Locale.ROOT);
            if (!seenSkus.add(skuKey)) {
                throw new IllegalArgumentException("Mã SKU '" + sku + "' bị trùng lặp trong file Excel");
            }
            if (adminProductRepository.existsSku(sku)) {
                throw new IllegalArgumentException("Mã SKU '" + sku + "' đã tồn tại trong hệ thống");
            }
        }

        return saveReq;
    }

    private Long resolveCategoryId(
            ImportProductRowRequest row,
            Map<Long, CategoryResponse> categoryById,
            Map<String, CategoryResponse> categoryByName) {
        if (row.categoryId() != null) {
            if (categoryById.containsKey(row.categoryId())) {
                return row.categoryId();
            }
            throw new IllegalArgumentException("Loại nội thất (Category ID: " + row.categoryId() + ") không tồn tại trong hệ thống");
        }
        if (row.categoryName() != null && !row.categoryName().trim().isEmpty()) {
            CategoryResponse matched = categoryByName.get(normalizeLookupKey(row.categoryName()));
            if (matched != null) {
                return matched.id();
            }
            throw new IllegalArgumentException("Không tìm thấy danh mục '" + row.categoryName().trim() + "' trong hệ thống");
        }
        throw new IllegalArgumentException("Vui lòng cung cấp danh mục hoặc mã danh mục cho sản phẩm");
    }

    private static String normalizeLookupKey(String input) {
        if (input == null) return "";
        return Normalizer.normalize(input.trim().replace("&", " va "), Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "")
                .replace('đ', 'd')
                .replace('Đ', 'd')
                .toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9]+", " ")
                .trim();
    }

    private record ValidatedImportItem(SaveProductRequest productRequest, ImportProductRowRequest rawRow) {
    }

    // Ghi thay đổi sản phẩm và lưu chênh lệch so với bản trước khi sửa.
    @Transactional
    public ProductDetailDto updateProduct(Long id, SaveProductRequest req, Long actorUserId) {
        if (!adminProductRepository.existsById(id)) {
            throw new IllegalArgumentException("Không tìm thấy sản phẩm với ID: " + id);
        }

        validateProductRequest(req);

        if (!adminCategoryRepository.existsById(req.categoryId())) {
            throw new IllegalArgumentException("Loại nội thất (Category ID: " + req.categoryId() + ") không tồn tại trong hệ thống");
        }

        Map<String, Object> before = audit.snapshot(id);
        adminProductRepository.updateProduct(id, req);
        audit.record(id, actorUserId, before);
        return getProductDetail(id);
    }

    // Đổi trạng thái bán và ghi vào nhật ký sản phẩm.
    @Transactional
    public boolean toggleProductStatus(Long id, Long actorUserId) {
        Map<String, Object> before = audit.snapshot(id);
        ProductDetailDto product = getProductDetail(id);
        boolean newActive = !Boolean.TRUE.equals(product.isActive());
        adminProductRepository.updateProductActive(id, newActive);
        audit.record(id, actorUserId, before);
        return newActive;
    }

    // Chỉ cập nhật nhóm trường nội dung dùng cho quyền nhân viên nội dung.
    @Transactional
    public ProductDetailDto updateProductContent(Long id, java.util.Map<String, Object> body, Long actorUserId) {
        if (!java.util.Set.of("name", "description", "imageUrl").containsAll(body.keySet())
                || !(body.get("name") instanceof String name) || name.isBlank() || name.trim().length() > 200
                || (body.get("description") != null && !(body.get("description") instanceof String))
                || (body.get("imageUrl") != null && !(body.get("imageUrl") instanceof String))) {
            throw new IllegalArgumentException("Chỉ được cập nhật tên (1–200 ký tự), mô tả và ảnh sản phẩm");
        }
        Map<String, Object> before = audit.snapshot(id);
        ProductDetailDto existing = getProductDetail(id);
        adminProductRepository.updateProductContent(id, name.trim(),
                body.containsKey("description") ? (String) body.get("description") : existing.description(),
                body.containsKey("imageUrl") ? (String) body.get("imageUrl") : existing.imageUrl());
        audit.record(id, actorUserId, before);
        return getProductDetail(id);
    }

    // Kiểm tra và lưu ảnh tải lên, sau đó cập nhật album của sản phẩm.
    @Transactional
    public List<ProductImageDto> uploadProductImages(Long productId, List<MultipartFile> files, Long actorUserId, boolean makePrimary) {
        Map<String, Object> before = audit.snapshot(productId);
        ProductDetailDto product = getProductDetail(productId);

        if (files == null || files.isEmpty()) {
            throw new IllegalArgumentException("Vui lòng chọn ít nhất 1 file ảnh");
        }

        List<ProductImageDto> currentImages = product.images();
        int currentCount = currentImages != null ? currentImages.size() : 0;
        boolean hasPrimary = currentImages != null && currentImages.stream().anyMatch(img -> Boolean.TRUE.equals(img.isPrimary()));

        if (makePrimary && product.imageUrl() != null && !product.imageUrl().isBlank()
                && (currentImages == null || currentImages.stream().noneMatch(img -> product.imageUrl().equals(img.imageUrl())))) {
            adminProductRepository.insertProductImage(productId, product.imageUrl(), false, ++currentCount);
        }

        Long firstImageId = null;
        for (int i = 0; i < files.size(); i++) {
            MultipartFile file = files.get(i);
            if (file == null || file.isEmpty()) continue;

            String fileUrl = fileStorageService.storeFile(file);
            boolean isPrimary = !hasPrimary && firstImageId == null;
            int displayOrder = currentCount + i + 1;

            Long imageId = adminProductRepository.insertProductImage(productId, fileUrl, isPrimary, displayOrder);
            if (firstImageId == null) firstImageId = imageId;

            if (isPrimary && (product.imageUrl() == null || product.imageUrl().trim().isEmpty())) {
                adminProductRepository.updateProductImageUrl(productId, fileUrl);
            }
        }

        if (firstImageId == null) throw new IllegalArgumentException("Vui lòng chọn file ảnh có dữ liệu");
        if (makePrimary) adminProductRepository.setPrimaryImage(productId, firstImageId);
        audit.record(productId, actorUserId, before);
        return adminProductRepository.findImagesByProductId(productId);
    }

    // Thêm URL ảnh hợp lệ vào album và cập nhật thông tin ảnh khi cần.
    @Transactional
    public List<ProductImageDto> addDirectImageUrl(Long productId, String imageUrl, Long actorUserId) {
        if (imageUrl == null || imageUrl.trim().isEmpty()) {
            throw new IllegalArgumentException("Đường dẫn URL ảnh không được để trống");
        }

        Map<String, Object> before = audit.snapshot(productId);
        ProductDetailDto product = getProductDetail(productId);
        List<ProductImageDto> currentImages = product.images();
        int currentCount = currentImages != null ? currentImages.size() : 0;
        boolean hasPrimary = currentImages != null && currentImages.stream().anyMatch(img -> Boolean.TRUE.equals(img.isPrimary()));

        boolean isPrimary = !hasPrimary;
        adminProductRepository.insertProductImage(productId, imageUrl.trim(), isPrimary, currentCount + 1);

        if (isPrimary && (product.imageUrl() == null || product.imageUrl().trim().isEmpty())) {
            adminProductRepository.updateProductImageUrl(productId, imageUrl.trim());
        }

        audit.record(productId, actorUserId, before);
        return adminProductRepository.findImagesByProductId(productId);
    }

    // Đổi ảnh đại diện trong album và ghi lịch sử thay đổi.
    @Transactional
    public void setPrimaryImage(Long productId, Long imageId, Long actorUserId) {
        if (!adminProductRepository.existsById(productId)) {
            throw new IllegalArgumentException("Sản phẩm không tồn tại");
        }
        Map<String, Object> before = audit.snapshot(productId);
        adminProductRepository.setPrimaryImage(productId, imageId);
        audit.record(productId, actorUserId, before);
    }

    // Gỡ ảnh khỏi album và xử lý lại ảnh đại diện khi cần.
    @Transactional
    public void deleteProductImage(Long productId, Long imageId, Long actorUserId) {
        if (!adminProductRepository.existsById(productId)) {
            throw new IllegalArgumentException("Sản phẩm không tồn tại");
        }
        Map<String, Object> before = audit.snapshot(productId);
        adminProductRepository.deleteProductImage(productId, imageId);
        audit.record(productId, actorUserId, before);
    }

    // Đọc lịch sử theo mốc ID để tải thêm các thay đổi cũ.
    public List<ProductAuditDto> getProductAuditLog(Long productId, Long beforeId) {
        if (beforeId != null && beforeId < 1) throw new IllegalArgumentException("Mốc nhật ký không hợp lệ");
        getProductDetail(productId);
        return audit.findByProductId(productId, beforeId);
    }

    // Chặn dữ liệu giá, tồn hoặc thông tin sản phẩm sai trước khi ghi.
    private void validateProductRequest(SaveProductRequest req) {
        if (req.name() == null || req.name().trim().isEmpty()) {
            throw new IllegalArgumentException("Tên sản phẩm không được để trống");
        }
        if (req.name().trim().length() > 200) {
            throw new IllegalArgumentException("Tên sản phẩm không được vượt quá 200 ký tự");
        }
        if (req.unit() != null && req.unit().trim().length() > 50) {
            throw new IllegalArgumentException("Đơn vị tính không được vượt quá 50 ký tự");
        }
        if (req.categoryId() == null) {
            throw new IllegalArgumentException("Vui lòng chọn loại nội thất cho sản phẩm");
        }
        if (req.sellingPrice() == null || req.sellingPrice().signum() <= 0
                || req.sellingPrice().stripTrailingZeros().scale() > 0
                || req.sellingPrice().compareTo(MAX_PRICE) > 0) {
            throw new IllegalArgumentException("Giá bán phải là số nguyên VNĐ từ 1 đến 10.000.000.000");
        }
        if (req.quantity() == null || req.quantity() < 0 || req.quantity() > MAX_QUANTITY) {
            throw new IllegalArgumentException("Số lượng tồn kho phải từ 0 đến 1.000.000");
        }
    }
}
