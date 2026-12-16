package com.durgashakti.admin.service;

import java.io.IOException;

public interface GstService {
    byte[] exportGstReport(java.time.OffsetDateTime from, java.time.OffsetDateTime to, String format) throws IOException;
}
